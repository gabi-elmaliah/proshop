import asyncHandler from '../middleware/asyncHandler.js';
import User from '../model/userModel.js';
import { AuthError } from '../middleware/errorMiddleware.js';
import RefreshToken from '../model/refreshTokenModel.js';
import { clearAuthCookies, createSession, findActiveSession, hashToken, setAccessCookie } from '../utils/generateToekn.js';
//@desc Auth user & get token
//@route POST /api/users/auth
//@access Public
const authUser=asyncHandler(async(req,res)=>{

    const {email,password}=req.body;

    const user=await User.findOne({email});

    if(user && (await user.matchPassword(password))){
          
        await createSession(res, user._id);
        
        res.status(200).json({
            _id:user._id,
            name:user.name,
            email:user.email,
            isAdmin:user.isAdmin,
        })
    }
    else{
        throw new AuthError('INVALID_CREDENTIALS', 'Invalid email or password');
    }
    

});

//@desc Register user
//@route POST /api/users
//@access Public

const registerUser=asyncHandler(async(req,res)=>{
    const {name,email,password}=req.body;

    const userExists=await User.findOne({email})
    if(userExists){
        res.status(400);
        throw new Error('User already exists');
    }

    const user=await User.create({
        name,
        email,
        password
    })
    if(user){
        await createSession(res, user._id);

        res.status(201).json({
            _id:user._id,
            name:user.name,
            email:user.email,
            isAdmin:user.isAdmin,
        })
    }
    else{
        res.status(400);
        throw new Error('Invalid user data');
    }

});

// POST /api/users/refresh uses only the refresh cookie.
export const refreshAccessToken = asyncHandler(async (req, res) => {
    const session = await findActiveSession(req.cookies.refreshToken);
    if (!session || !(await User.exists({ _id: session.userId }))) {
        throw new AuthError('REFRESH_TOKEN_INVALID', 'Invalid or expired refresh token');
    }

    setAccessCookie(res, session);
    res.status(204).end();
});

// Logout also works when the access cookie has already expired.
const logoutUser = asyncHandler(async (req, res) => {
    const raw = req.cookies.refreshToken;
    if (typeof raw === 'string' && raw) {
        await RefreshToken.deleteOne({ tokenHash: hashToken(raw) });
    }
    clearAuthCookies(res);
    res.status(200).json({ message: 'Logged out successfully' });
});

//@desc Get user profile
//@route GET /api/users/profile
//@access Private
const getUserProfile=asyncHandler(async(req,res)=>{
    const user=await User.findById(req.user._id);
    if(user){
        res.status(200).json({
            _id:user._id,
            name:user.name,
            email:user.email,
            isAdmin:user.isAdmin,
        })

    }
    else{
        res.status(404);
        throw new Error('User not found');
    }
});

//@desc Update user profile
//@route PUT /api/users/profile
//@access Private
const updateUserProfile=asyncHandler(async(req,res)=>{
    const user=await User.findById(req.user._id);
    if(user){
        user.name=req.body.name || user.name;
        user.email=req.body.email || user.email;
        if(req.body.password){
            const session = await findActiveSession(req.cookies.refreshToken);
            if (!session || !session._id.equals(req.sessionId) || !session.userId.equals(user._id)) {
                throw new AuthError('REFRESH_TOKEN_INVALID', 'Invalid or expired refresh token');
            }

            // Keep the session that authorized this password change.
            await RefreshToken.deleteMany({ userId: user._id, _id: { $ne: session._id } });
            user.password = req.body.password;
        }

        const updatedUser=await user.save();
        res.status(200).json({
            _id:updatedUser._id,
            name:updatedUser.name,
            email:updatedUser.email,
            isAdmin:updatedUser.isAdmin,
        })
    }
    else{
        res.status(404);
        throw new Error('User not found');
    }
    
});

//@desc Get users
//@route Get /api/users
//@access Private/Admin
const getUsers=asyncHandler(async(req,res)=>{
    const users=await User.find({});
    res.status(200).json(users);
});

//@desc Get user by ID
//@route Get /api/users/:id
//@access Private/Admin
const getUserById=asyncHandler(async(req,res)=>{
    const user=await User.findById(req.params.id).select('-password');
    if(user){
        res.status(200).json(user);
    }else{
        res.status(404);
        throw new Error('User not found');
    }
});



//@desc Delete user
//@route DELETE /api/users/:id
//@access Private/Admin
const deleteUser=asyncHandler(async(req,res)=>{
    const user=await User.findById(req.params.id);
    if(user){
        if(user.isAdmin){
            res.status(400);
            throw new Error('Can not delete admin user');
        }
        await RefreshToken.deleteMany({ userId: user._id });
        await User.deleteOne({_id:user._id});
        res.status(200).json({message:'User removed'});
    }else{
        res.status(404);
        throw new Error('User not found');
    }
});

//@desc Update user
//@route PUT /api/users/:id
//@access Private/Admin
const updateUser=asyncHandler(async(req,res)=>{
    const user=await User.findById(req.params.id);
    if(user){
        user.name=req.body.name || user.name;
        user.email=req.body.email || user.email;
        user.isAdmin=Boolean(req.body.isAdmin);
        
        const updatedUser=await user.save();
        res.status(200).json({
            _id:updatedUser._id,
            name:updatedUser.name,
            email:updatedUser.email,
            isAdmin:updatedUser.isAdmin,
        })
    }

});


export {authUser, registerUser, logoutUser, getUserProfile, updateUserProfile, getUsers, deleteUser, getUserById, updateUser};










