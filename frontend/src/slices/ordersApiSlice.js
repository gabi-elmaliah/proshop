import {apiSlice} from "./apiSlice";
import {ORDERS_URL,PAYPAL_URL} from "../constants";


export const ordersApiSlice=apiSlice.injectEndpoints({
    endpoints: (builder)=>({
        createOrder: builder.mutation({
            extraOptions: { requiresAuth: true },
            query: (order)=>({
                url: ORDERS_URL,
                method: 'POST',
                body: {...order}
            })
        }),
        getOrderDetails: builder.query({
            extraOptions: { requiresAuth: true },
            query: (orderId)=>({
                url: `${ORDERS_URL}/${orderId}`,
                method: 'GET'
            }),
            keepUnusedDataFor: 5
        }),

        payOrder:builder.mutation({
            extraOptions: { requiresAuth: true },
            query:({orderId,details})=>({
                url:`${ORDERS_URL}/${orderId}/pay`,
                method:'PUT',
                body:{...details}
            })
        }),

        getPayPalClientId: builder.query({
            query: ()=>({
                url: PAYPAL_URL,
                method: 'GET'
            }),
            keepUnusedDataFor: 5
        }),

        getMyOrders: builder.query({
            extraOptions: { requiresAuth: true },
            query: ()=>({
                url: `${ORDERS_URL}/mine`,
                method: 'GET'
            }),
            keepUnusedDataFor: 5
        }),

        getOrders: builder.query({
            extraOptions: { requiresAuth: true },
            query: ()=>({
                url: ORDERS_URL,
            }),
            keepUnusedDataFor: 5,
            
        }),
        deliverOrder:builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(orderId)=>({
                url:`${ORDERS_URL}/${orderId}/deliver`,
                method:'PUT',
            })
        })

    })
})

export const {useCreateOrderMutation,useGetOrderDetailsQuery,usePayOrderMutation,useGetPayPalClientIdQuery,useGetMyOrdersQuery,useGetOrdersQuery,useDeliverOrderMutation}=ordersApiSlice