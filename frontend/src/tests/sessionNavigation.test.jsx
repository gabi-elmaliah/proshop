import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { rest } from 'msw';
import { server } from './server';
import { renderApp } from './renderApp';
import App from '../App';
import PrivateRoute from '../components/PrivateRoute';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import PlaceOrderScreen from '../screens/PlaceOrderScreen';
import ProfileScreen from '../screens/ProfileScreen';
import { sessionEnded, setCredentials } from '../slices/authSlice';
import { apiSlice } from '../slices/apiSlice';

const user = { _id: 'a', name: 'Shopper', email: 'a@example.test' };
const routes = [{ path: '/', element: <App />, children: [
    { path: 'login', element: <LoginScreen /> },
    { path: 'register', element: <RegisterScreen /> },
    { element: <PrivateRoute />, children: [
        { path: 'profile', element: <ProfileScreen /> },
        { path: 'placeorder', element: <PlaceOrderScreen /> },
        { path: 'shipping', element: <div>Shipping details</div> },
    ] },
] }];
const open = path => renderApp(path, undefined, routes);
beforeEach(() => {
    localStorage.setItem('userInfo', JSON.stringify(user));
    server.use(
        rest.get('/api/users/profile', (req, res, ctx) => res(ctx.json(user))),
        rest.get('/api/orders/mine', (req, res, ctx) => res(ctx.json([]))),
        rest.post('/api/users/auth', (req, res, ctx) => res(ctx.json(user)))
    );
});
afterEach(() => localStorage.clear());

async function logout() {
    fireEvent.click(await screen.findByText('Shopper'));
    fireEvent.click(await screen.findByText('Logout'));
}

test('logout waits for success and a failed logout can be retried', async () => {
    let attempts = 0;
    server.use(rest.post('/api/users/logout', (req, res, ctx) =>
        res(ctx.status(++attempts === 1 ? 503 : 200), ctx.json({}))));
    const { store, router } = open('/profile');
    await logout();
    expect(await screen.findByText(/could not log out/i)).toBeVisible();
    expect(store.getState().auth.userInfo).toEqual(user);
    expect(router.state.location.pathname).toBe('/profile');
    await logout();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toBe('');
    expect(store.getState().auth.userInfo).toBeNull();
    expect(attempts).toBe(2);
});

test('expiration preserves the full profile location across registration and login', async () => {
    const target = '/profile?tab=orders&sort=desc#history';
    const { store, router } = open(target);
    await screen.findByText('Shopper');
    act(() => { store.dispatch(sessionEnded('expired')); });
    await screen.findByText('Register');
    expect(new URLSearchParams(router.state.location.search).get('redirect')).toBe(target);
    fireEvent.click(screen.getByText('Register'));
    fireEvent.click(await screen.findByText('Login'));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(router.state.location).toMatchObject({
        pathname: '/profile', search: '?tab=orders&sort=desc', hash: '#history',
    }));
    expect(store.getState().auth.endReason).toBeNull();
});

test('expired checkout resumes at shipping without replaying the order', async () => {
    const items = [{ _id: 'p', name: 'Camera', qty: 1, price: 10 }];
    localStorage.setItem('cart', JSON.stringify({
        cartItems: items, shippingAddress: { address: 'Private' }, paymentMethod: 'Paypal',
    }));
    const order = jest.fn((req, res, ctx) => res(ctx.status(401), ctx.json({ code: 'TOKEN_INVALID' })));
    server.use(rest.post('/api/orders', order));
    const { store, router } = open('/placeorder');
    fireEvent.click(await screen.findByRole('button', { name: /place order/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign In' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/shipping'));
    expect(store.getState().cart.cartItems).toEqual(items);
    expect(order).toHaveBeenCalledTimes(1);
});

test.each(['//example.org', 'https://example.org', '/login?redirect=/profile', '/REGISTER/', '/a/..//example.org'])(
    'unsafe return destination %s falls back to home', async destination => {
        const { router } = open('/login?redirect=' + encodeURIComponent(destination));
        await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    }
);

test('a late profile response cannot replace a different account', async () => {
    const { store } = open('/profile');
    const replacement = { ...user, _id: 'b', name: 'New user' };
    server.use(rest.put('/api/users/profile', (req, res, ctx) => {
        store.dispatch(setCredentials(replacement));
        return res(ctx.json(user));
    }));
    fireEvent.click(await screen.findByRole('button', { name: /update/i }));
    await screen.findByText('New user');
    await waitFor(() => expect(apiSlice.endpoints.getMyOrders.select()(store.getState()).isSuccess).toBe(true));
    expect(store.getState().auth.userInfo).toEqual(replacement);
});

test('logout waits for in-flight refresh and blocks retries', async () => {
    const events = [];
    const { store } = open('/');
    await screen.findByText('Shopper');
    const dispatch = name => store.dispatch(apiSlice.endpoints[name].initiate());
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    server.use(
        rest.get('/api/orders/mine', (req, res, ctx) => {
            events.push('orders');
            return res(ctx.status(401), ctx.json({ code: 'TOKEN_MISSING' }));
        }),
        rest.post('/api/users/refresh', async (req, res, ctx) => {
            events.push('refresh');
            await pending;
            events.push('finished');
            return res(ctx.status(204));
        }),
        rest.post('/api/users/logout', (req, res, ctx) => {
            events.push('logout');
            return res(ctx.json({}));
        })
    );
    const orders = dispatch('getMyOrders');
    await waitFor(() => expect(events).toContain('refresh'));
    const signOut = dispatch('logout');
    finish();
    await Promise.all([orders, signOut]);
    expect(events).toEqual(['orders', 'refresh', 'finished', 'logout']);
});

test('failed logout releases the refresh pause for the next request', async () => {
    const { store } = open('/');
    await screen.findByText('Shopper');
    let attempts = 0;
    server.use(
        rest.post('/api/users/logout', (req, res, ctx) => res(ctx.status(503))),
        rest.get('/api/orders/mine', (req, res, ctx) => ++attempts === 1
            ? res(ctx.status(401), ctx.json({ code: 'TOKEN_EXPIRED' })) : res(ctx.json([]))),
        rest.post('/api/users/refresh', (req, res, ctx) => res(ctx.status(204)))
    );
    const failed = await store.dispatch(apiSlice.endpoints.logout.initiate());
    expect(failed.error.status).toBe(503);
    const orders = await store.dispatch(apiSlice.endpoints.getMyOrders.initiate());
    expect(orders.data).toEqual([]);
    expect(attempts).toBe(2);
});
