'use client';

// Текст самой ошибки не показываем: посетителю он не поможет.
export default function BusinessError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Не получилось загрузить страницу</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Попробуйте ещё раз через минуту.</p>
      <button type="button" onClick={() => retry()} className="mt-6 cursor-pointer underline">
        Повторить
      </button>
    </main>
  );
}
