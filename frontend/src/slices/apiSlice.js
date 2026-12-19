import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { BASE_URL, USERS_URL } from '../constants';
import { sessionEnded } from './authSlice';

const rawQuery = fetchBaseQuery({ baseUrl: BASE_URL });
const sessions = new WeakMap();
const retryable = ['TOKEN_MISSING', 'TOKEN_EXPIRED'];
const terminal = ['TOKEN_INVALID', 'REFRESH_TOKEN_INVALID'];

// Each store has its own refresh coordinator, replaced on account changes.
function coordinator(api, generation) {
    let session = sessions.get(api.getState);
    if (session?.generation !== generation) {
        session = { generation, revision: 0, pending: null, loggingOut: false };
        sessions.set(api.getState, session);
    }
    return session;
}

function refreshOnce(session, api) {
    if (!session.pending) {
        // Cancelling one component's request must not abort refresh for other callers.
        const controller = new AbortController();
        session.pending = rawQuery(
            { url: USERS_URL + '/refresh', method: 'POST' },
            { ...api, signal: controller.signal }
        ).then(result => {
            if (!result.error) session.revision++;
            return result;
        }).finally(() => {
            session.pending = null;
        });
    }
    return session.pending;
}

const cancelled = () => ({ error: { status: 'CUSTOM_ERROR', error: 'Session changed or request cancelled' } });

export async function baseQueryWithReauth(args, api, options) {
    const { generation, userInfo } = api.getState().auth;
    if (api.endpoint === 'logout') {
        const session = coordinator(api, generation);
        if (session.loggingOut) return cancelled();
        session.loggingOut = true;
        try {
            if (session.pending) await session.pending;
            if (api.getState().auth.generation !== generation) return cancelled();
            return await rawQuery(args, api, options);
        } finally {
            session.loggingOut = false;
        }
    }
    if (!options?.requiresAuth || !userInfo) return rawQuery(args, api, options);

    const session = coordinator(api, generation);
    const revision = session.revision;
    const stale = () => session.loggingOut || api.signal.aborted || api.getState().auth.generation !== generation;
    if (stale()) return cancelled();
    let result = await rawQuery(args, api, options);
    if (stale()) return cancelled();
    if (result.error?.status !== 401) return result;

    const code = result.error.data?.code;
    if (retryable.includes(code)) {
        // A late 401 may belong to a request sent before a completed refresh.
        if (session.revision === revision) {
            const refresh = await refreshOnce(session, api);
            if (stale()) return cancelled();
            if (refresh.error) {
                if (refresh.error.status === 401 && terminal.includes(refresh.error.data?.code)) {
                    api.dispatch(sessionEnded('expired'));
                }
                if (refresh.error.status === 'FETCH_ERROR' || refresh.error.status >= 500) {
                    return { error: {
                        ...refresh.error,
                        data: { message: 'Could not refresh your session. Please try again.' },
                    } };
                }
                return refresh;
            }
        }
        result = await rawQuery(args, api, options);
        if (stale()) return cancelled();
        if (result.error?.status === 401) api.dispatch(sessionEnded('expired'));
    } else if (terminal.includes(code)) {
        api.dispatch(sessionEnded('expired'));
    }
    return result;
}

export const apiSlice = createApi({
    baseQuery: baseQueryWithReauth,
    tagTypes: ['Product', 'Order', 'User'],
    endpoints: () => ({}),
});
