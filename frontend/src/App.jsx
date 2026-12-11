import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { fetchCurrentUser } from './redux/slices/authSlice.js';
import AppRouter from './routes/AppRouter.jsx';

export default function App() {
  const dispatch = useDispatch();

  // Restore the session from the httpOnly cookie on first load.
  useEffect(() => {
    dispatch(fetchCurrentUser());
  }, [dispatch]);

  return <AppRouter />;
}
