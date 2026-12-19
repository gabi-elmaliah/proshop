import {USERS_URL} from "../constants";
import { apiSlice } from "./apiSlice";

export const usersApiSlice = apiSlice.injectEndpoints({
    endpoints:(builder)=>({
        login:builder.mutation({
            query:(data)=>({
                url: `${USERS_URL}/auth`,
                method:'POST',
                body:data,
            }),
        }),
        logout:builder.mutation({
            query:()=>({
                url: `${USERS_URL}/logout`,
                method:'POST',
            })
        }),

        register:builder.mutation({
            query:(data)=>({
                url: `${USERS_URL}`,
                method:'POST',
                body:data
            })

            }),
        getProfile: builder.query({
            extraOptions: { requiresAuth: true },
            query: () => ({ url: `${USERS_URL}/profile`, method: 'GET' }),
        }),
        profile: builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(data)=>({
                url:`${USERS_URL}/profile`,
                method:'PUT',
                body:data
            })
        }),
        getUsers:builder.query({
            extraOptions: { requiresAuth: true },
            query:()=>({
                url: `${USERS_URL}`,
            }),
            providesTags: ['User'],
            keepUnusedDataFor:5
        }),
        deleteUser:builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(id)=>({
                url: `${USERS_URL}/${id}`,
                method:'DELETE'
            })
        }),
        getUserDetails:builder.query({
            extraOptions: { requiresAuth: true },
            query:(id)=>({
                url:`${USERS_URL}/${id}`
            }),
            keepUnusedDataFor:5,
        }),

        updateUser: builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(data)=>({
                url: `${USERS_URL}/${data.userId}`,
                method:'PUT' ,
                body:data
            }),
            invalidatesTags:['Users']
        })

    }),
});

export const {useGetProfileQuery,useLoginMutation,useLogoutMutation,useRegisterMutation,useProfileMutation,useGetUsersQuery,useDeleteUserMutation,useGetUserDetailsQuery,useUpdateUserMutation} = usersApiSlice;

