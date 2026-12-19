import { getCollection, type CollectionEntry } from 'astro:content';

export type Product = CollectionEntry<'products'>;
export type Category = CollectionEntry<'categories'>;

const byOrder = <T extends { data: { order: number; title: string } }>(a: T, b: T) =>
  a.data.order - b.data.order || a.data.title.localeCompare(b.data.title, 'ar');

// النشر المجدول (طلب المالك 2026-11-23، قبل سفره شهرين): المنتج ذو publishDate القادم يبقى مخفيًا تمامًا —
// لا تُبنى صفحته ولا يظهر في القوائم ولا sitemap — حتى يحين يومه بتوقيت الكويت؛ البناء اليومي (deploy.yml) يُظهره.
const todayKuwait = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuwait', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const isDue = (d?: Date) => !d || d.toISOString().slice(0, 10) <= todayKuwait();

/** المنتجات المنشورة فقط (المسودات والمجدولة لموعد قادم لا تظهر في الموقع) */
export const publishedProducts = async () =>
  (await getCollection('products', ({ data }) => !data.draft && isDue(data.publishDate))).sort(byOrder);

/** الأقسام التي فيها منتج منشور واحد على الأقل — القسم الفارغ لا تُنشأ له صفحة */
export const categoriesWithProducts = async () => {
  const products = await publishedProducts();
  const used = new Set(products.map((p) => p.data.category).filter(Boolean));
  return (await getCollection('categories')).filter((c) => used.has(c.id)).sort(byOrder);
};

export const productsIn = async (categoryId: string) =>
  (await publishedProducts()).filter((p) => p.data.category === categoryId);

/** منتجات/أعمال كل خدمة: التنجيد والتصليح بحقل service، والتفصيل = كل منتج تفصيل ليس عمل خدمة */
export const productsForService = async (serviceId: string) =>
  (await publishedProducts()).filter((p) =>
    serviceId === 'tafseel-kanab' ? !p.data.service && !p.data.inStock : p.data.service === serviceId,
  );

/**
 * الكنب فقط، بلا الجلسات العربية الأرضية. الجلسة الأرضية أرخص بكثير (من 24) من الكنب (من 41)،
 * فلا تدخل في حساب «سعر تفصيل الكنب» حتى لا يُعلن للكنب سعر ليس له. سعرها يُعرض وحده باسمها.
 */
export const FLOOR_SEATING = 'majalis-arabiya';
export const sofasOnly = (list: Product[]) => list.filter((p) => p.data.category !== FLOOR_SEATING);

/** عدد النماذج بصيغة عربية سليمة: نموذج واحد، نموذجان، 3 نماذج، 11 نموذجًا */
export const designsCountAr = (n: number) =>
  n === 1 ? 'نموذج واحد' : n === 2 ? 'نموذجان' : n % 100 >= 3 && n % 100 <= 10 ? `${n} نماذج` : `${n} نموذجًا`;

/** أقل سعر للمتر بين مجموعة منتجات (للعناوين والأوصاف) */
export const priceFrom = (list: Product[]) => {
  const prices = list.map((p) => p.data.price).filter((n): n is number => typeof n === 'number' && n > 0);
  return prices.length ? Math.min(...prices) : undefined;
};

/** أقل وأعلى سعر للمتر بين مجموعة منتجات */
export const priceRange = (list: Product[]) => {
  const prices = list.map((p) => p.data.price).filter((n): n is number => typeof n === 'number' && n > 0);
  return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : undefined;
};

/**
 * عبارة السعر تُحسب من المنتجات المنشورة، فلا يختلف رقم في العنوان أو الوصف عن الصفحة أبدًا:
 * «من 24 د.ك للمتر»، أو «22 د.ك للمتر» إن كان كل المنتجات بسعر واحد.
 */
export const priceTextAr = (list: Product[]) => {
  const r = priceRange(list);
  if (!r) return 'بسعر حسب المقاس';
  return r.min === r.max ? `${r.min} د.ك للمتر` : `من ${r.min} د.ك للمتر`;
};

export const priceTextEn = (list: Product[], short = false) => {
  const r = priceRange(list);
  const unit = short ? 'KWD/m' : 'KWD per metre';
  if (!r) return 'priced to your measurements';
  return r.min === r.max ? `${r.min} ${unit}` : `from ${r.min} ${unit}`;
};

/** الرمز الذي يُكتب في لوحة التحكم (العنوان، الوصف، H1، الأسئلة) ويُستبدل عند البناء بعبارة السعر */
export const PRICE_TOKEN = '{من_السعر}';
export const fillPrice = (text: string, list: Product[]) =>
  text.includes(PRICE_TOKEN) ? text.split(PRICE_TOKEN).join(priceTextAr(list)) : text;

/** المناطق التي نُفّذت فيها أعمال من مجموعة منتجات، مع رابط أول عمل في كل منطقة */
export const areasOf = (list: Product[]) => {
  const map = new Map<string, Product>();
  for (const p of list) if (p.data.area && !map.has(p.data.area)) map.set(p.data.area, p);
  return [...map.entries()].map(([area, product]) => ({ area, product }));
};

export const productUrl = (p: Product) => `/products/${p.id}/`;

/** كل صور المنتج بالترتيب (الأولى هي الرئيسية)، بحد أقصى 8 */
export const productImages = (p: Product) => {
  const d = p.data;
  const all = [...d.images, ...(d.image ? [d.image] : []), ...d.gallery];
  const seen = new Set<string>();
  return all.filter((img) => (seen.has(img.src) ? false : (seen.add(img.src), true))).slice(0, 8);
};

/** وصف بديل للصورة: من اللوحة إن وُجد، وإلا اسم المنتج */
export const productAlt = (p: Product) => p.data.imageAlt || `${p.data.title} — ${'قنفات الضجيج'}`;
