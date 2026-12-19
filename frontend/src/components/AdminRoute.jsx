import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { loginFor } from '../utils/returnPath';

export default function AdminRoute() {
    const user = useSelector(state => state.auth.userInfo);
    const location = useLocation();
    if (!user) return <Navigate to={loginFor(location)} replace />;
    return user.isAdmin ? <Outlet /> : <Navigate to="/" replace />;
}
