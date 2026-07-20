import { useTranslation } from 'react-i18next'

export default function AboutUs() {
  const { t } = useTranslation()

  return (
    <div className="page-shell-narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('about.title')}</h1>
          <p className="page-subtitle">项目技术与能力概览</p>
        </div>
      </div>

      <div className="surface p-6 space-y-6">
        <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
          {t('about.description')}
        </p>

        <div>
          <h3 className="text-sm font-medium text-[var(--color-text)] mb-3">{t('about.techStack')}</h3>
          <div className="flex flex-wrap gap-2">
            {['React', 'FastAPI', 'LangChain', 'MySQL', 'Redis', 'ChromaDB'].map((tech) => (
              <span key={tech} className="chip chip-active">
                {tech}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-medium text-[var(--color-text)] mb-3">{t('about.features')}</h3>
          <ul className="space-y-2">
            {['aiChat', 'noteTaking', 'knowledgeBase', 'review'].map((key) => (
              <li key={key} className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-accent)]" />
                {t(`about.featureList.${key}`)}
              </li>
            ))}
          </ul>
        </div>

      </div>
    </div>
  )
}
