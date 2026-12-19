import SessionGate from './components/SessionGate';
import { Container } from 'react-bootstrap';
import Header from './components/Header';
import Footer from './components/Footer'; 
import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { endReasonConsumed } from './slices/authSlice';
import { loginFor } from './utils/returnPath';
import { Outlet, Navigate, useLocation } from 'react-router-dom'
import {ToastContainer} from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css';


const Layout = () => {
  const reason = useSelector(state => state.auth.endReason);
  const dispatch = useDispatch();
  const location = useLocation();
  const atLogin = location.pathname === '/login';

  useEffect(() => {
    if (reason && atLogin) dispatch(endReasonConsumed());
  }, [reason, atLogin, dispatch]);

  // Redirect before nested guards can replace the original location.
  if (reason && !atLogin) {
    return <Navigate replace to={reason === 'expired' ? loginFor(location) : '/login'} />;
  }

  return (
    <div>
      <Header />
      <main className='py-3' >
        <Container>
          <Outlet />
        </Container>
      </main>
      <Footer />
    </div>
  )
}

export default function App() {
  return (
    <>
      <SessionGate><Layout /></SessionGate>
      <ToastContainer />
    </>
  );
}
