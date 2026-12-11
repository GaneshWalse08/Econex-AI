import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import { clearAuthError, register as registerUser, selectAuth } from '../../redux/slices/authSlice.js';

// Mirrors the backend policy (backend/src/validators/auth.validators.js); the server re-validates.
const schema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().min(1, 'Email is required').pipe(z.email('Enter a valid email address')),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72, 'Password must be at most 72 characters')
      .regex(/[A-Za-z]/, 'Password must contain a letter')
      .regex(/[0-9]/, 'Password must contain a number'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' });

export default function RegisterPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { submitting, error } = useSelector(selectAuth);
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema) });

  useEffect(() => () => { dispatch(clearAuthError()); }, [dispatch]);

  const onSubmit = async ({ name, email, password }) => {
    const result = await dispatch(registerUser({ name, email, password }));
    if (registerUser.fulfilled.match(result)) navigate('/dashboard', { replace: true });
  };

  const serverFieldError = (field) => error?.details?.find((d) => d.field === field)?.message;

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white">Create your account</h1>
      <p className="mt-1 text-sm text-slate-400">Start building ESG-aware, personalised portfolios.</p>

      <form className="mt-8 space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {error && !error.details && (
          <p role="alert" className="rounded-lg border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">{error.message}</p>
        )}
        <Input label="Full name" autoComplete="name" error={errors.name?.message ?? serverFieldError('name')} {...register('name')} />
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message ?? serverFieldError('email')} {...register('email')} />
        <Input label="Password" type="password" autoComplete="new-password" error={errors.password?.message ?? serverFieldError('password')} {...register('password')} />
        <Input label="Confirm password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
        <Button type="submit" className="w-full" loading={submitting}>Create account</Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-400">
        Already have an account? <Link to="/login" className="font-medium text-brand-400 hover:text-brand-300">Sign in</Link>
      </p>
    </div>
  );
}
