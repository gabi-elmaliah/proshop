import { rest } from 'msw';
import { server } from './server';
import { screen } from '@testing-library/react';
import { createAppStore } from '../store';
import { sessionEnded, setCredentials } from '../slices/authSlice';
import { addToCart, saveShippingAddress, savePaymentMethod } from '../slices/cartSlice';
import { apiSlice } from '../slices/apiSlice';
import '../slices/ordersApiSlice';
import { renderApp } from './renderApp';

const user = { _id: 'a', name: 'Shopper', email: 'a@example.test', isAdmin: false };
const item = { _id: 'product', name: 'Camera', price: 20, qty: 2 };
const orders = [{ _id: 'order', user: user._id }];
const selectOrders = apiSlice.endpoints.getMyOrders.select();

afterEach(() => localStorage.clear());

function signedInStore() {
    const store = createAppStore();
    store.dispatch(setCredentials(user));
    store.dispatch(addToCart(item));
    store.dispatch(saveShippingAddress({ address: 'Private street' }));
    store.dispatch(savePaymentMethod('Paypal'));
    localStorage.setItem('theme', 'dark');
    store.dispatch(apiSlice.util.upsertQueryEntries([
        { endpointName: 'getMyOrders', arg: undefined, value: orders },
    ]));
    expect(selectOrders(store.getState()).data).toEqual(orders);
    return store;
}

test.each(['manual', 'expired'])('%s session cleanup leaves only non-sensitive cart data', reason => {
    const store = signedInStore();
    const { generation } = store.getState().auth;
    store.dispatch(sessionEnded(reason));
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(localStorage.getItem('userInfo')).toBeNull();
    const { auth, cart } = store.getState();
    expect(auth).toMatchObject({ userInfo: null, endReason: reason, generation: generation + 1 });
    expect(cart).toMatchObject({
        cartItems: [item], shippingAddress: {}, paymentMethod: '', totalPrice: '56.00',
    });
    expect(selectOrders(store.getState()).isUninitialized).toBe(true);
    expect(JSON.parse(localStorage.getItem('cart'))).toEqual(cart);
    const reloaded = createAppStore().getState();
    expect(reloaded.cart).toEqual(cart);
    expect(reloaded.auth.userInfo).toBeNull();
});

test('profile edits preserve checkout and orders, account replacement clears private data', () => {
    const store = signedInStore();
    const { generation } = store.getState().auth;
    store.dispatch(setCredentials({ ...user, name: 'Updated' }));
    expect(store.getState().auth.generation).toBe(generation);
    expect(store.getState().cart.shippingAddress.address).toBe('Private street');
    expect(selectOrders(store.getState()).data).toEqual(orders);
    const nextUser = { ...user, _id: 'b', name: 'Second shopper' };
    store.dispatch(setCredentials(nextUser));
    expect(selectOrders(store.getState()).isUninitialized).toBe(true);
    expect(store.getState().auth.generation).toBe(generation + 1);
    expect(createAppStore().getState().auth.userInfo).toEqual(nextUser);
    expect(createAppStore().getState().cart).toMatchObject({
        cartItems: [item], shippingAddress: {}, paymentMethod: '',
    });
});

test('the app header renders the restored profile in a fresh store', async () => {
    server.use(rest.get('/api/users/profile', (req, res, ctx) => res(ctx.json(user))));
    localStorage.setItem('userInfo', JSON.stringify(user));
    const { router } = renderApp('/cart');
    expect(router.state.location.pathname).toBe('/cart');
    expect(await screen.findByText(user.name)).toBeInTheDocument();
});
