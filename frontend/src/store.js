import { configureStore, createListenerMiddleware } from '@reduxjs/toolkit';
import { apiSlice } from './slices/apiSlice';
import cartReducer, { resetCart } from './slices/cartSlice';
import authReducer from './slices/authSlice';

export function createAppStore(preloadedState) {
    const sessions = createListenerMiddleware();
    sessions.startListening({
        predicate: (action, current, previous) => current.auth.generation !== previous.auth.generation,
        effect: (action, api) => {
            // Direct switches between accounts skip the sessionEnded action.
            if (api.getOriginalState().auth.userInfo && api.getState().auth.userInfo) {
                api.dispatch(resetCart());
            }
            api.dispatch(apiSlice.util.resetApiState());
        },
    });

    return configureStore({
        reducer: {
            [apiSlice.reducerPath]: apiSlice.reducer,
            cart: cartReducer,
            auth: authReducer,
        },
        preloadedState,
        middleware: getDefaultMiddleware => getDefaultMiddleware()
            .prepend(sessions.middleware)
            .concat(apiSlice.middleware),
    });
}

export default createAppStore();
