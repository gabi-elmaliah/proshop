import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { PayPalScriptProvider } from '@paypal/react-paypal-js';
import { HelmetProvider } from 'react-helmet-async';
import { createAppStore } from '../store';
import App from '../App';

export function renderApp(route = '/', state, routes = [{ path: '*', element: <App /> }]) {
    const store = createAppStore(state);
    const router = createMemoryRouter(routes, { initialEntries: [route] });
    render(
        <HelmetProvider>
            <Provider store={store}>
                <PayPalScriptProvider deferLoading={true}>
                    <RouterProvider router={router} />
                </PayPalScriptProvider>
            </Provider>
        </HelmetProvider>
    );
    return { store, router };
}
