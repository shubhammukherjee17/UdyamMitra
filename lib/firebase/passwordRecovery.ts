import { sendPasswordResetEmail, type Auth } from 'firebase/auth';

export async function requestPasswordReset(auth: Auth, email: string, loginUrl: string) {
  try {
    await sendPasswordResetEmail(auth, email.trim(), { url: loginUrl });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code !== 'auth/user-not-found' && code !== 'auth/user-disabled') throw error;
  }
}
