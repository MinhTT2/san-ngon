import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { authHref, safeNext } from '@/lib/safe-next';
import { PasswordResetForm } from '@/components/password-reset-form';

export const metadata: Metadata = { title: 'Đặt lại mật khẩu — Sân Ngon' };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; token?:string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next ?? '/don-cua-toi');
  if (!params.token) redirect(`${authHref('/quen-mat-khau', next)}&loi=1`);
  return <main className="mx-auto max-w-lg px-5 py-12"><section className="space-y-6 rounded-card border border-hairline bg-card p-6">
    <h1 className="font-display text-3xl font-bold text-pitch">Đặt mật khẩu mới</h1>
    <p className="text-sm leading-6 text-ink-secondary">Nhập mật khẩu mới cho tài khoản của bạn.</p>
    <PasswordResetForm mode="update" next={next} />
  </section></main>;
}
