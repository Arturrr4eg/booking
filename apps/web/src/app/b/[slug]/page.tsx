import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getCachedBusiness } from '@/shared/api/cached-business';
import { formatDuration, formatPrice } from '@/shared/lib/format';

type Props = Pick<PageProps<'/b/[slug]'>, 'params'>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await getCachedBusiness(slug);
  // Ошибку не бросаем: что показать посетителю, решает страница.
  if (!result.ok) return { title: 'Страница недоступна' };

  const { name, description } = result.business;
  return { title: name, description: description ?? `Онлайн-запись: ${name}` };
}

export default function BusinessPage({ params }: Props) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 p-8">
      {/* slug известен только при запросе. Ждём его внутри границы, чтобы остальное
          попало в оболочку, собранную заранее. */}
      <Suspense fallback={<p className="text-zinc-500">Загружаем…</p>}>
        <BusinessContent params={params} />
      </Suspense>
    </main>
  );
}

async function BusinessContent({ params }: Props) {
  const { slug } = await params;
  const result = await getCachedBusiness(slug);

  if (!result.ok) {
    if (result.kind === 'not_found') notFound();
    throw new Error('Не удалось загрузить бизнес');
  }

  const { name, description, services } = result.business;

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{name}</h1>
      {description && <p className="mt-2 text-zinc-600 dark:text-zinc-400">{description}</p>}

      <h2 className="mt-8 text-xl font-semibold">Услуги</h2>
      {services.length === 0 ? (
        <p className="mt-4 text-zinc-500">Услуг пока нет.</p>
      ) : (
        <ul className="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">
          {services.map((service) => (
            <li key={service.id} className="flex items-start justify-between gap-4 py-4">
              <div className="min-w-0">
                <p className="font-medium break-words">{service.name}</p>
                {service.description && (
                  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                    {service.description}
                  </p>
                )}
                <p className="mt-1 text-sm text-zinc-500">{formatDuration(service.durationMin)}</p>
              </div>
              <p className="shrink-0 font-medium">{formatPrice(service.priceCents)}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
