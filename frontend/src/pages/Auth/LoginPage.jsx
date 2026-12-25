import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import { clearAuthError, login, selectAuth } from '../../redux/slices/authSlice.js';

const schema = z.object({
  email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Password is required'),
});

export default function LoginPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { submitting, error, notice } = useSelector(selectAuth);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema) });

  useEffect(() => () => { dispatch(clearAuthError()); }, [dispatch]);

  const onSubmit = async (values) => {
    const result = await dispatch(login(values));
    if (login.fulfilled.match(result)) navigate(location.state?.from ?? '/dashboard', { replace: true });
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white">Welcome back</h1>
      <p className="mt-1 text-sm text-slate-400">Sign in to your ECONEX AI workspace.</p>

      <form className="mt-8 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {notice && !error && <p role="status" className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-200">{notice}</p>}
        {error && <p role="alert" className="rounded-lg border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{error.message}</p>}
        <Input label="Email" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
        <Input label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <Button type="submit" className="w-full" loading={submitting}>Sign in</Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-400">
        New to ECONEX? <Link to="/register" className="font-medium text-brand-400 hover:text-brand-300">Create an account</Link>
      </p>
    </div>
  );
}
