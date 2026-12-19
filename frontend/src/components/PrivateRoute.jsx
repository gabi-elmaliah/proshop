import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { loginFor } from '../utils/returnPath';

export default function PrivateRoute() {
    const user = useSelector(state => state.auth.userInfo);
    const location = useLocation();
    return user ? <Outlet /> : <Navigate to={loginFor(location)} replace />;
}
