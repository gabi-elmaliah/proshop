import { rest } from 'msw';
import { server } from './server';
import { createAppStore } from '../store';
import { sessionEnded, setCredentials } from '../slices/authSlice';
import { apiSlice } from '../slices/apiSlice';
import '../slices/ordersApiSlice';
import '../slices/usersApiSlice';
import '../slices/productsApiSlice';

const refreshUrl = '/api/users/refresh';
const user = { _id: 'a' };
let store;
const call = (name, arg) => store.dispatch(apiSlice.endpoints[name].initiate(arg));
const deny = (code, status = 401) => (req, res, ctx) => res(ctx.status(status), ctx.json({ code }));

beforeEach(() => {
    store = createAppStore();
    store.dispatch(setCredentials(user));
});
afterEach(() => {
    store.dispatch(apiSlice.util.resetApiState());
    localStorage.clear();
});

test('protected orders use the mocked API', async () => {
    server.use(rest.get('/api/orders/mine', (req, res, ctx) => res(ctx.json([]))));
    expect((await call('getMyOrders')).data).toEqual([]);
});

test('three concurrent protected calls share one refresh, including a late 401', async () => {
    let refreshCalls = 0;
    let orderWrites = 0;
    const attempts = [0, 0, 0];
    const handler = index => (req, res, ctx) => {
        if (++attempts[index] === 1) {
            return res(ctx.delay(index === 2 ? 120 : 0), ctx.status(401),
                ctx.json({ code: index === 0 ? 'TOKEN_MISSING' : 'TOKEN_EXPIRED' }));
        }
        if (index === 1) orderWrites++;
        return res(ctx.json({ ok: true }));
    };
    server.use(
        rest.get('/api/orders/mine', handler(0)),
        rest.post('/api/orders', handler(1)),
        rest.get('/api/users', handler(2)),
        rest.post(refreshUrl, (req, res, ctx) => {
            refreshCalls++;
            return res(ctx.delay(25), ctx.status(204));
        })
    );
    const results = await Promise.all([call('getMyOrders'), call('createOrder', {}), call('getUsers')]);
    expect(refreshCalls).toBe(1);
    expect(attempts).toEqual([2, 2, 2]);
    expect(orderWrites).toBe(1);
    results.forEach(result => expect(result.data).toEqual({ ok: true }));
});

test.each(['TOKEN_INVALID', 'REFRESH_TOKEN_INVALID', 'repeat'])('%s ends auth without looping', async code => {
    let refreshCalls = 0;
    let attempts = 0;
    server.use(
        rest.post('/api/orders', (req, res, ctx) => {
            attempts++;
            return deny(code === 'TOKEN_INVALID' ? code : 'TOKEN_EXPIRED')(req, res, ctx);
        }),
        rest.post(refreshUrl, (req, res, ctx) => {
            refreshCalls++;
            return code === 'REFRESH_TOKEN_INVALID' ? deny(code)(req, res, ctx) : res(ctx.status(204));
        })
    );
    await call('createOrder', {});
    expect(store.getState().auth.endReason).toBe('expired');
    expect(refreshCalls).toBe(code === 'TOKEN_INVALID' ? 0 : 1);
    expect(attempts).toBe(code === 'repeat' ? 2 : 1);
});

test('public, forbidden, credential and guest errors bypass refresh', async () => {
    const refresh = jest.fn(deny('REFRESH_TOKEN_INVALID'));
    server.use(
        rest.post(refreshUrl, refresh),
        rest.post('/api/users/auth', deny('INVALID_CREDENTIALS')),
        rest.post('/api/users', deny('TOKEN_MISSING')),
        rest.post('/api/users/logout', deny('TOKEN_EXPIRED')),
        rest.get('/api/products/top', deny('TOKEN_MISSING')),
        rest.get('/api/users', deny('FORBIDDEN', 403)),
        rest.get('/api/orders/mine', deny('TOKEN_MISSING'))
    );
    for (const name of ['login', 'register', 'logout', 'getTopProducts', 'getUsers']) {
        expect((await call(name)).error).toBeDefined();
    }
    expect(store.getState().auth.userInfo).toEqual(user);
    store.dispatch(sessionEnded('manual'));
    await call('getMyOrders');
    expect(refresh).not.toHaveBeenCalled();
});

test.each(['offline', '503'])('refresh failure %s preserves auth and allows recovery', async failure => {
    let refreshCalls = 0;
    let attempts = 0;
    server.use(
        rest.post('/api/orders', (req, res, ctx) => ++attempts < 3
            ? deny('TOKEN_MISSING')(req, res, ctx) : res(ctx.json({ ok: true }))),
        rest.post(refreshUrl, (req, res, ctx) => {
            if (++refreshCalls > 1) return res(ctx.status(204));
            return failure === 'offline' ? res.networkError('offline') : res(ctx.status(503));
        })
    );
    const first = await call('createOrder', {});
    expect(first.error.data.message).toMatch(/try again/i);
    expect(first.error.status).toBe(failure === 'offline' ? 'FETCH_ERROR' : 503);
    expect(store.getState().auth.userInfo).toEqual(user);
    expect(attempts).toBe(1);
    expect((await call('createOrder', {})).data).toEqual({ ok: true });
    expect(refreshCalls).toBe(2);
});

test('a transport error never replays a mutation', async () => {
    const write = jest.fn((req, res) => res.networkError('offline'));
    server.use(rest.post('/api/orders', write));
    expect((await call('createOrder', {})).error.status).toBe('FETCH_ERROR');
    expect(write).toHaveBeenCalledTimes(1);
});

test.each(['logout', 'replacement'])('no replay after %s during refresh', async action => {
    const write = jest.fn(deny('TOKEN_EXPIRED'));
    server.use(
        rest.post('/api/orders', write),
        rest.post(refreshUrl, (req, res, ctx) => {
            store.dispatch(action === 'logout' ? sessionEnded('manual') : setCredentials({ _id: 'b' }));
            return res(ctx.status(204));
        })
    );
    await call('createOrder', {});
    expect(write).toHaveBeenCalledTimes(1);
    expect(store.getState().auth.userInfo).toEqual(action === 'logout' ? null : { _id: 'b' });
});

test('cancelling the first caller does not cancel refresh for another order', async () => {
    let refreshed = false;
    let first;
    const renew = jest.fn((req, res, ctx) => {
        first.abort();
        refreshed = true;
        return res(ctx.delay(20), ctx.status(204));
    });
    server.use(
        rest.post(refreshUrl, renew),
        rest.post('/api/orders', (req, res, ctx) => refreshed
            ? res(ctx.json({ ok: true })) : deny('TOKEN_EXPIRED')(req, res, ctx))
    );
    first = call('createOrder', { id: 1 });
    const second = call('createOrder', { id: 2 });
    expect((await first).error.name).toBe('AbortError');
    expect((await second).data).toEqual({ ok: true });
    expect(renew).toHaveBeenCalledTimes(1);
});
