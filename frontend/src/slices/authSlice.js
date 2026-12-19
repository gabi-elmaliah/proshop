import { createSlice } from '@reduxjs/toolkit';

const authSlice = createSlice({
    name: 'auth',
    initialState: () => ({
        userInfo: JSON.parse(localStorage.getItem('userInfo')),
        generation: 0,
        endReason: null,
    }),
    reducers: {
        setCredentials(state, { payload }) {
            if (state.userInfo?._id !== payload._id) state.generation++;
            state.userInfo = payload;
            state.endReason = null;
            localStorage.setItem('userInfo', JSON.stringify(payload));
        },
        endReasonConsumed(state) {
            state.endReason = null;
        },
        sessionEnded(state, { payload }) {
            state.userInfo = null;
            state.generation++;
            state.endReason = payload;
            localStorage.removeItem('userInfo');
        },
    },
});

export default authSlice.reducer;
export const { setCredentials, sessionEnded, endReasonConsumed } = authSlice.actions;
