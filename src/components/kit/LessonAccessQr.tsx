import { PlaceholderImage } from "@/components/ui/PlaceholderImage";
import { Section } from "@/components/ui/Section";

interface LessonAccessQrProps {
  kitName: string;
  slug: string;
  url: string;
  qrSvg: string;
}

// Generic until real lessons (thumbnail, name, duration) are uploaded per kit.
const LESSON_TITLES = ["Урок 1", "Урок 2", "Урок 3", "Урок 4"];

export function LessonAccessQr({ kitName, slug, url, qrSvg }: LessonAccessQrProps) {
  return (
    <Section tone="lavender">
      <div className="mx-auto max-w-sm text-center">
        <h1 className="text-2xl font-semibold text-ink-900">Видео уроци</h1>
        <p className="mt-2 text-ink-700">За комплект „{kitName}“</p>
        <p className="mt-1 text-sm text-ink-700/70">Код: {slug}</p>

        <div
          className="mx-auto mt-6 w-full max-w-[280px] rounded-2xl bg-paper-50 p-4 shadow-sm"
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />
        <p className="mt-4 break-all text-xs text-ink-700/70">{url}</p>
      </div>

      <div className="mx-auto mt-10 grid max-w-2xl grid-cols-2 gap-4 sm:gap-6">
        {LESSON_TITLES.map((title) => (
          <div key={title} className="min-w-0 text-center">
            <PlaceholderImage
              label="Видеото предстои"
              alt={`${title} — видеото предстои да бъде добавено`}
              aspect="portrait"
            />
            <p className="mt-2 font-medium text-ink-900">{title}</p>
            <p className="text-sm text-ink-700/70">Продължителност: предстои</p>
          </div>
        ))}
      </div>
    </Section>
  );
}
