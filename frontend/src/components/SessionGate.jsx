import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button } from 'react-bootstrap';
import { setCredentials } from '../slices/authSlice';
import { useGetProfileQuery } from '../slices/usersApiSlice';
import Loader from './Loader';

export default function SessionGate({ children }) {
    const dispatch = useDispatch();
    const { userInfo, generation } = useSelector(state => state.auth);
    // Only verify the identity restored at mount. New logins already came from the API.
    const [initialGeneration, setInitialGeneration] = useState(() => userInfo ? generation : null);
    const checking = initialGeneration === generation;
    const { data, isSuccess, isFetching, isError, refetch } = useGetProfileQuery(undefined, {
        skip: !checking,
        refetchOnMountOrArgChange: true,
    });

    useEffect(() => {
        if (checking && isSuccess && !isFetching) {
            dispatch(setCredentials(data));
            setInitialGeneration(null);
        }
    }, [checking, isSuccess, isFetching, data, dispatch]);

    if (!checking) return children;
    if (isError && !isFetching) {
        return (
            <main className="container py-4">
                <p role="alert">We couldn't verify your session. Please try again.</p>
                <Button onClick={() => refetch()}>Retry</Button>
            </main>
        );
    }
    return <Loader />;
}
