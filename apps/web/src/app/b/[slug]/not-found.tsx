import Link from 'next/link';

export default function BusinessNotFound() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Такой страницы нет</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Проверьте ссылку, по которой перешли.</p>
      <Link href="/" className="mt-6 inline-block underline">
        На главную
      </Link>
    </main>
  );
}
