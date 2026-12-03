import { Section } from "@/components/ui/Section";

const points = [
  "Материалите са внимателно подбрани, висококачествени, подходящи за всякакво ниво на рисуване",
  "Илюстрациите са авторски принтове",
  "Видео уроците учат на много повече от „оцветяване“ — тук ще разберете как да боравите с акварела, какви техники да прилагате, как да комбинирате цветовете, както и ефектни „номера“ за още по-завършени картини.",
  "Всичко в кутията премислено до последния детайл — от вас е само водата",
];

function HeartIcon() {
  return (
    <svg viewBox="0 0 20 18" aria-hidden="true" className="h-5 w-5 shrink-0 fill-lavender-300">
      <path d="M10 17.5 1.8 10.4C-0.6 8.3-0.3 4.4 2.5 2.8c2-1.1 4.4-0.5 5.9 1.3l1.6 1.9 1.6-1.9c1.5-1.8 3.9-2.4 5.9-1.3 2.8 1.6 3.1 5.5 0.7 7.6L10 17.5z" />
    </svg>
  );
}

export function WhyNotJustAnotherKit() {
  return (
    <Section tone="lavender">
      <div className="mx-auto max-w-2xl rounded-2xl bg-burgundy-800 p-8 text-paper-50 sm:p-12">
        <h2 className="text-center text-3xl font-semibold text-accent-400">
          Защо това не е поредният комплект за рисуване?
        </h2>
        <ul className="mt-8 space-y-4 text-lg">
          {points.map((point) => (
            <li key={point} className="flex items-start gap-3">
              <HeartIcon />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
