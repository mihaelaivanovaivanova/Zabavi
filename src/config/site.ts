import type { DeliveryMethod } from "@/domain/shipping/types";
import type { PaymentMethodOption } from "@/domain/payment/types";
import type { Product, Testimonial } from "@/domain/product/types";

/**
 * Single source of truth for all public-facing content. Nothing here is
 * invented: prices, delivery times and return terms stay as explicit TBD
 * placeholders until the business confirms real figures.
 */
export const siteConfig = {
  brand: {
    name: "ЗАБАВЍ",
    wordmark: "ЗАБАВЍ",
    tagline: "Забавѝ. Поеми си дъх. Направи място за себе си.",
    description:
      "ЗАБАВЍ създава премиум творчески подаръци, които канят към пауза, спокойствие и истински момент с четка в ръка.",
    url: "https://zabavi.bg",
  },
  contact: {
    email: "contact@zabavi.bg",
    phone: "+359 877 788 203",
  },
  /** Real registered trader behind the site — same legal entity as smisul.bg, reused as-is. */
  company: {
    legalName: "„ФИЛЧЕВ УЕБ“ ЕООД",
    legalNameEn: "Filchev Web LTD",
    manager: "Владимир Стоянов Филчев",
    eik: "208699419",
    vatRegistered: false,
    address: "България, гр. Варна 9000, р-н „Одесос“, ул. „Баба Тонка“ № 7, ет. 2, ап. 4",
  },
  /** Left empty until real handles are provided — never invent social links. */
  social: {
    instagram: null as string | null,
    facebook: null as string | null,
    tiktok: null as string | null,
  },
} as const;

export const product: Product = {
  slug: "akvarelen-nabor",
  name: "Акварелни комплекти и ВИДЕО уроци „ЗАБАВЍ“",
  tagline:
    "Свобода да пробваш, дори когато започваш с готови контури. Подари време за наслада и творчество, ние се грижим за останалото.",
  description:
    "Цялостен авторски комплект за рисуване с акварел, създаден за всеки, който иска спокоен творчески момент – 4 авторски скици и качествени материали на всичко необходимо, елегантно опаковани като подарък.",
  gallery: [
    {
      label: "Снимка на опакования комплект",
      alt: "Опакован акварелен creative kit ЗАБАВЍ с панделка",
    },
    {
      label: "Съдържанието на кутията, подредено",
      alt: "Платна, бои, четка, палитра и съд за вода, подредени до отворената кутия",
    },
    {
      label: "Детайл от илюстрация с акварел",
      alt: "Близък план на частично оцветена акварелна илюстрация от комплекта",
    },
    {
      label: "Комплектът като подарък",
      alt: "Опакованият комплект, поднесен като подарък с панделка",
    },
  ],
  boxContents: [
    "4 оригинални илюстрации с контури, подходящи за начинаещи",
    "6 координирани акварелни цвета, поднесени като цветни капки",
    "Четка за рисуване",
    "Художническа палитра за смесване",
    "Малък съд за вода",
    "Елегантна подаръчна опаковка с панделка и място за лично послание",
  ],
  highlights: [
    "Авторски акварели",
    "Висококачествени материали",
    "4 детайлни видео урока за завършване на самите илюстрации",
    "Всичко необходимо за цялостно завършване",
    "Елегантна подаръчна опаковка",
  ],
  illustrationsSection: {
    heading: "Четирите илюстрации",
    intro:
      "Всяка кутия включва четири готови композиции с контури — достатъчно разнообразни, за да избереш настроението на момента.",
  },
  howItWorksSection: {
    heading: "Как протича рисуването",
    steps: [
      {
        title: "Отвори и подреди",
        description:
          "Изкарай материалите от кутията — това е всичко, което ти трябва, за да започнеш акварелното пътешествие. (П.С. само водата е от теб.)",
      },
      {
        title: "Избери илюстрация",
        description: "Всяко от четирите платна има готов контур — просто избери коя композиция ти говори днес.",
      },
      {
        title: "Смеси цветовете",
        description: "Шестте акварелни капки се разтварят с няколко капки вода директно върху палитрата.",
      },
      {
        title: "Рисувай без бързане",
        description: "Контурите водят ръката ти — няма грешни решения, само момент спокойствие с четка в ръка.",
      },
    ],
  },
  illustrations: [
    {
      title: "Илюстрация №1",
      description: "Контурна композиция, подходяща за първи стъпки с акварел.",
      image: { label: "Илюстрация №1", alt: "Контурна скица №1 от комплекта" },
    },
    {
      title: "Илюстрация №2",
      description: "Контурна композиция, подходяща за първи стъпки с акварел.",
      image: { label: "Илюстрация №2", alt: "Контурна скица №2 от комплекта" },
    },
    {
      title: "Илюстрация №3",
      description: "Контурна композиция, подходяща за първи стъпки с акварел.",
      image: { label: "Илюстрация №3", alt: "Контурна скица №3 от комплекта" },
    },
    {
      title: "Илюстрация №4",
      description: "Контурна композиция, подходяща за първи стъпки с акварел.",
      image: { label: "Илюстрация №4", alt: "Контурна скица №4 от комплекта" },
    },
  ],
  variants: [
    {
      id: "christmas-magic",
      label: "Магията на Коледа",
      badge: "Лимитирано",
      intro: "Коледа. Вълшебство. Топлина. Уют и малко време за удоволствия.",
      contents: [
        "4 авторски картички за рисуване",
        "2 бр. висококачествени четки за акварел",
        "6 бр. отливки от висококачествени акварелни бои",
        "1 бр. палитра за смесване на боите",
        "1 бр. златен маркер за контур",
        "1 бр. бял маркер за детайли",
        "1 бр. подложен фазер",
        "1 бр. щипка",
      ],
      bonus: [
        "4 мини принта на идеи за завършване на картините",
        "QR код с нагледно видео с инструкции и техники за имплементиране",
      ],
    },
    { id: "winter-silence", label: "Зимна тишина" },
  ],
  currency: "EUR",
  rating: 5,
};

/**
 * Real quotes from real customers (collected before the site existed).
 */
export const testimonials: Testimonial[] = [
  {
    author: "Симона Стойчева",
    quote: "Много ми хареса! Помислено е за всичко и не трябваше да губя време за подготовки, просто си рисуваш!",
  },
  {
    author: "Красимира Христова",
    quote: "Взех го за подарък и май доста се хареса :)",
  },
  {
    author: "Руслана Иванова",
    quote:
      "Видеата към всяка картинка ми бяха много полезни, никога не бях рисувала с акварел и пак се получиха супер!",
  },
  {
    author: "Кристина Маринова",
    quote: "Отдавна не бях релаксирала и поччивала така",
  },
  {
    author: "Даниел Горанов",
    quote: "Гаджето много му се зарадва",
  },
  {
    author: "Михаела Димитрова",
    quote:
      "Все се канех да започна пак да рисувам и все си намирах извинения. Този комплект го направи супер лесно - просто го отворих и започнах",
  },
  {
    author: "Симона Георгиева",
    quote: "Взех го за подарък за мама - тя много му се зарадва и вече си е сложила в рамка две от картините :)",
  },
];

export function getProductBySlug(slug: string): Product | undefined {
  return slug === product.slug ? product : undefined;
}

const BOX_NOW_LOGO = { src: "/shipping/box-now.svg", alt: "BOX NOW" };
const SPEEDY_LOGO = { src: "/shipping/speedy.png", alt: "Speedy" };

export const deliveryMethods: DeliveryMethod[] = [
  {
    id: "box_now",
    label: "BOX NOW",
    description: "Доставка до автомат на BOX NOW.",
    available: true,
    estimatedDays: "3-4 работни дни",
    logo: BOX_NOW_LOGO,
  },
  {
    id: "speedy_office",
    label: "Speedy",
    description: "Доставка до офис на Speedy.",
    available: true,
    estimatedDays: "1-2 работни дни",
    logo: SPEEDY_LOGO,
  },
  {
    id: "speedy_locker",
    label: "Speedy (автомат)",
    description: "Доставка до автомат на Speedy.",
    available: true,
    estimatedDays: "1-2 работни дни",
    logo: SPEEDY_LOGO,
  },
  {
    id: "courier",
    label: "Speedy (до адрес)",
    description: "Доставка до адрес с Speedy.",
    available: true,
    estimatedDays: "1-2 работни дни",
    logo: SPEEDY_LOGO,
  },
];

export const paymentMethods: PaymentMethodOption[] = [
  {
    id: "card_icard",
    label: "Карта (iCard)",
    description: "Сигурно онлайн разплащане с карта. В тази демонстрация плащането не се обработва реално.",
    isDemo: true,
  },
  {
    id: "cash_on_delivery",
    label: "Наложен платеж",
    description: "Плащане в брой при получаване на пратката.",
    isDemo: true,
  },
];

/**
 * Temporary checkout toggles for the current test phase: card payment and
 * BOX NOW delivery are both hidden from real visitors (only cash on delivery
 * / Speedy are offered) and the COD surcharge stops being charged while card
 * payment is hidden. Neither integration nor the admin's configurable COD
 * fee is removed — flip these back to `true` to restore them once ready. A
 * logged-in admin can still preview and test both live while they're off
 * (see CheckoutFormWithAdminPreview in checkout/page.tsx and the matching
 * gates in api/checkout/route.ts) — iCard needs a publicly reachable
 * callback URL and can't be tested from localhost, and BOX NOW's own fixes
 * (P410 recovery, tracking number) are similarly best verified against its
 * real API before real customers see either option.
 */
export const checkoutFeatureFlags = {
  cardPaymentEnabled: false,
  codFeeEnabled: false,
  boxNowEnabled: false,
};

/**
 * Temporary: only kits listed here are shown on the landing page's variant
 * picker. Add a variant's id once it's ready — its admin pricing, checkout
 * and cart wiring stay in place regardless of what's listed here.
 */
export const visibleVariantIds: readonly string[] = ["christmas-magic", "winter-silence"];

/**
 * Temporary: "winter-silence" doesn't have its own "what's in the box" clip
 * yet, so it shows "christmas-magic"'s instead — display only, both on the
 * site and in its own admin edit page. Its own `boxContentsVideoUrl` stays
 * `null` in the database; saving this kit's edit form never writes the
 * borrowed URL into it. Remove this mapping once a real clip is shot for it.
 */
export const boxContentsVideoFallbackSource: Record<string, string> = {
  "winter-silence": "christmas-magic",
};

export interface FaqItem {
  question: string;
  answer: string;
}

export const faq: FaqItem[] = [
  {
    question: "За кого е подходящ комплектът?",
    answer:
      "Илюстрациите имат готови контури, така че наборът е подходящ за начинаещи и за хора без предишен опит с акварел.",
  },
  {
    question: "Какво точно получавам в кутията?",
    answer:
      "Четири оригинални илюстрации с контури, шест координирани акварелни цвета, четка, палитра за смесване, малък съд за вода и елегантна опаковка с панделка и място за лично послание.",
  },
  {
    question: "Мога ли да добавя лично послание към подаръка?",
    answer: "Да — при поръчката има поле за незадължително лично послание, което се предава заедно с подаръка.",
  },
  {
    question: "Какви са цената и начините на доставка?",
    answer: "Цената и условията за доставка предстои да бъдат публикувани тук.",
  },
];

export interface ObjectionItem {
  question: string;
  answer: string;
}

export const objections: ObjectionItem[] = [
  {
    question: "…не мога да рисувам?",
    answer:
      "Можеш да започнеш и без предишен опит. Скиците ти дават основата, а видео уроците показват вариант за рисуване и техники, които да опиташ.",
  },
  {
    question: "…объркам нещо?",
    answer:
      "Не всяка непланирана следа трябва да се поправя. Понякога можеш да я включиш в картината, да промениш посоката или просто да опиташ различно следващия път. Тук няма оценяване.",
  },
  {
    question: "…нямам много свободно време?",
    answer: "Не е нужно да рисуваш всичко наведнъж. Можеш да разделиш работата на части и да продължиш в друг ден.",
  },
  {
    question: "…искам да науча техники, а не само да оцветявам?",
    answer:
      "Във видео уроците има техники, които да приложиш върху скиците. Можеш да се упражняваш и да използваш наученото и в следващи собствени рисунки.",
  },
  {
    question: "…не искам да следвам урока?",
    answer:
      "Можеш да използваш само отделни насоки или да рисуваш изцяло по свой начин. Изборът на цветове и крайният вид на картината са твои.",
  },
];

export const trustContent = {
  shipping: "Информация за срокове и цени на доставка: предстои да се добави.",
  returns: "Условия за връщане и рекламации: предстои да се добави.",
  payment: "Приемаме плащане с карта (чрез iCard) и наложен платеж. Подробности предстои да се добавят.",
};
