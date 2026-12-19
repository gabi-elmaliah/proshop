import { PRODUCTS_URL,UPLOAD_URL} from "../constants";
import { apiSlice } from "./apiSlice";

export const productsApiSlice = apiSlice.injectEndpoints({
    endpoints:(builder)=>({
        getProducts:builder.query({
            query:({keyword,pageNumber})=>({
                url: PRODUCTS_URL,
                params:{keyword,pageNumber}
            }),
            providesTags: ['Products'],
            keepUnusedDataFor:5

        }),
        getProductDetails:builder.query({
            query:(id)=>({
                url:`${PRODUCTS_URL}/${id}`
            }),
            keepUnusedDataFor:5
        }),
        crateProduct:builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(newProduct) => ({
                url: PRODUCTS_URL,
                method: 'POST',
            

            }),
            invalidatesTags: ['Products'],
        }),

        updateProduct:builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(data)=>({
                url:`${PRODUCTS_URL}/${data.productId}`,
                method:'PUT',
                body:data
            }),
            invalidatesTags: ['Products']
        }),
        uploadProductImage:builder.mutation({
            query:(data)=>({
                url: `${UPLOAD_URL}`,
                method:'POST',
                body:data
            })
        }),
        deleteProduct:builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(id)=>({
                url:`${PRODUCTS_URL}/${id}`,
                method:'DELETE'
            }),
        }),
        createReview:builder.mutation({
            extraOptions: { requiresAuth: true },
            query:(data)=>({
                url:`${PRODUCTS_URL}/${data.productId}/reviews`,
                method:'POST',
                body:data
            }),
            invalidatesTags:["Product"]
        }),
        getTopProducts:builder.query({
            query:()=>({
                url:`${PRODUCTS_URL}/top`
            }),
            keepUnusedDataFor:5,
        })
        
    }),

});

export const {useGetProductsQuery,useGetProductDetailsQuery,useCrateProductMutation,useUpdateProductMutation,useUploadProductImageMutation,useDeleteProductMutation,useCreateReviewMutation,useGetTopProductsQuery} = productsApiSlice;