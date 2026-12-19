import {createSlice} from '@reduxjs/toolkit'
import { updateCart } from '../utils/cartUtils';

import { sessionEnded } from './authSlice';

function clearCheckout(state) {
    state.shippingAddress = {};
    state.paymentMethod = '';
    return updateCart(state);
}

const cartSlice=createSlice({
    name:'cart',
    initialState: () => JSON.parse(localStorage.getItem('cart')) || {
        cartItems: [], shippingAddress: {}, paymentMethod: 'Paypal',
    },
    extraReducers: builder => {
        builder.addCase(sessionEnded, clearCheckout);
    },
    reducers:
    {
        addToCart:(state,action)=>{
            const item=action.payload;
            const exsitItem=state.cartItems.find((x)=>x._id===item._id);

            if (exsitItem){
                state.cartItems=state.cartItems.map((x)=>x._id===exsitItem._id ? item : x   
                )

            }
            else{
                state.cartItems=[...state.cartItems,item];
            }
              
            return updateCart(state);
        },
        removeFromCart:(state,action)=>{
            const id=action.payload;
            state.cartItems=state.cartItems.filter((x)=>x._id!==id);
            return updateCart(state);
        },
        saveShippingAddress:(state,action)=>{
            state.shippingAddress=action.payload;
            return updateCart(state);
        },
        savePaymentMethod:(state,action)=>{
            state.paymentMethod=action.payload;
            return updateCart(state);
        },
        clearCartItems:(state,action)=>{
            state.cartItems=[];
            return updateCart(state);
        },
        resetCart: clearCheckout,
    }
})

export const {addToCart,removeFromCart,saveShippingAddress,savePaymentMethod,clearCartItems,resetCart}=cartSlice.actions;
export default cartSlice.reducer;