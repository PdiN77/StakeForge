import { Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/ui';

export function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="max-w-xl mx-auto pt-16" data-testid="not-found">
      <EmptyState
        icon={<Compass size={32} aria-hidden />}
        title={t('Página não encontrada')}
        text={t(
          'O endereço que você abriu não existe no StakeForge. Volte para os seus bankrolls.',
        )}
        action={
          <Link
            to="/bankrolls"
            className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-sm font-medium text-accent-fg hover:bg-accent-hover"
          >
            {t('Ir para Bankrolls')}
          </Link>
        }
      />
    </div>
  );
}
