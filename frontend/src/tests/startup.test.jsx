import { StrictMode } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { rest } from 'msw';
import { server } from './server';
import { renderApp } from './renderApp';
import App from '../App';

const cached = { _id: 'a', name: 'Cached admin', isAdmin: true };
const verified = { ...cached, name: 'Verified shopper', isAdmin: false };
const profileUrl = '/api/users/profile';
function start() {
    return renderApp('/profile?tab=orders', undefined, [{
        path: '/', element: <StrictMode><App /></StrictMode>, children: [
            { path: 'profile', element: <div>Private content</div> },
            { path: 'login', element: <div>Login required</div> },
        ],
    }]);
}

beforeEach(() => localStorage.setItem('userInfo', JSON.stringify(cached)));
afterEach(() => localStorage.clear());

test('guest startup skips profile validation', async () => {
    localStorage.clear();
    const profile = jest.fn((req, res, ctx) => res(ctx.json(verified)));
    server.use(rest.get(profileUrl, profile));
    renderApp('/');
    expect(await screen.findByText('Sign In')).toBeVisible();
    expect(profile).not.toHaveBeenCalled();
});

test('cached admin data stays hidden until verified, including during outage and retry', async () => {
    let calls = 0;
    server.use(rest.get(profileUrl, (req, res, ctx) => ++calls === 1
        ? res(ctx.status(503)) : res(ctx.json(verified))));
    const { store } = start();
    expect(screen.queryByText('Admin')).toBeNull();
    expect(screen.queryByText('Cached admin')).toBeNull();
    expect(screen.getByRole('status')).toBeVisible();
    const retry = await screen.findByRole('button', { name: /retry/i });
    expect(screen.queryByText('Private content')).toBeNull();
    expect(store.getState().auth.userInfo).toEqual(cached);
    expect(JSON.parse(localStorage.getItem('userInfo'))).toEqual(cached);
    fireEvent.click(retry);
    expect(await screen.findByText('Verified shopper')).toBeVisible();
    expect(screen.getByText('Private content')).toBeVisible();
    expect(screen.queryByText('Admin')).toBeNull();
    expect(JSON.parse(localStorage.getItem('userInfo'))).toEqual(verified);
    expect(calls).toBe(2);
});

test('StrictMode startup refreshes once and retries profile once', async () => {
    let profiles = 0;
    const refresh = jest.fn((req, res, ctx) => res(ctx.status(204)));
    server.use(
        rest.get(profileUrl, (req, res, ctx) => ++profiles === 1
            ? res(ctx.status(401), ctx.json({ code: 'TOKEN_MISSING' })) : res(ctx.json(verified))),
        rest.post('/api/users/refresh', refresh)
    );
    start();
    expect(await screen.findByText('Verified shopper')).toBeVisible();
    expect(profiles).toBe(2);
    expect(refresh).toHaveBeenCalledTimes(1);
});

test('expired startup returns to login with the original destination', async () => {
    server.use(
        rest.get(profileUrl, (req, res, ctx) => res(ctx.status(401), ctx.json({ code: 'TOKEN_EXPIRED' }))),
        rest.post('/api/users/refresh', (req, res, ctx) =>
            res(ctx.status(401), ctx.json({ code: 'REFRESH_TOKEN_INVALID' })))
    );
    const { router, store } = start();
    expect(await screen.findByText('Login required')).toBeVisible();
    expect(new URLSearchParams(router.state.location.search).get('redirect')).toBe('/profile?tab=orders');
    await waitFor(() => expect(store.getState().auth.endReason).toBeNull());
    expect(localStorage.getItem('userInfo')).toBeNull();
});
