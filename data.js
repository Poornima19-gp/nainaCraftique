// Helper to generate crisp, colorful SVG dress illustrations as Data URLs
function makeDressSvg({ bg, primary, accent, style = 'frock', pattern = 'dots', label = '' }) {
  const patterns = {
    dots: `<circle cx="130" cy="215" r="4" fill="${accent}" opacity="0.75"/>
           <circle cx="160" cy="235" r="4" fill="${accent}" opacity="0.75"/>
           <circle cx="190" cy="215" r="4" fill="${accent}" opacity="0.75"/>
           <circle cx="145" cy="260" r="4" fill="${accent}" opacity="0.75"/>
           <circle cx="175" cy="260" r="4" fill="${accent}" opacity="0.75"/>`,
    stars: `<text x="128" y="228" font-size="14" fill="${accent}">✦</text>
            <text x="162" y="250" font-size="16" fill="${accent}">✦</text>
            <text x="184" y="224" font-size="13" fill="${accent}">✦</text>
            <text x="142" y="272" font-size="12" fill="${accent}">✦</text>`,
    stripes: `<line x1="108" y1="225" x2="212" y2="225" stroke="${accent}" stroke-width="5" opacity="0.7"/>
              <line x1="100" y1="250" x2="220" y2="250" stroke="${accent}" stroke-width="5" opacity="0.7"/>
              <line x1="94" y1="275" x2="226" y2="275" stroke="${accent}" stroke-width="6" opacity="0.8"/>`,
    floral: `<circle cx="140" cy="230" r="7" fill="${accent}" opacity="0.75"/>
             <circle cx="178" cy="245" r="8" fill="${accent}" opacity="0.75"/>
             <circle cx="152" cy="270" r="6" fill="${accent}" opacity="0.75"/>
             <circle cx="190" cy="272" r="6" fill="${accent}" opacity="0.75"/>`
  };

  const skirtPath =
    style === 'gown'
      ? 'M128 165 L75 305 Q160 325 245 305 L192 165 Z'
      : style === 'lehenga'
      ? 'M125 178 L80 302 Q160 318 240 302 L195 178 Z'
      : 'M128 168 L90 285 Q160 305 230 285 L192 168 Z';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 350">
    <defs>
      <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="100%" stop-color="#ffffff"/>
      </linearGradient>
    </defs>
    <rect width="320" height="350" fill="url(#bgGrad)"/>
    <circle cx="160" cy="185" r="110" fill="#ffffff" opacity="0.55"/>
    <!-- Hanger -->
    <path d="M160 44 C160 34 174 34 174 44 C174 52 160 54 160 62" fill="none" stroke="#9ca3af" stroke-width="4" stroke-linecap="round"/>
    <path d="M112 92 L160 62 L208 92" fill="none" stroke="#9ca3af" stroke-width="4" stroke-linecap="round"/>
    <!-- Sleeves / Straps -->
    <path d="M126 95 Q102 108 106 135 L128 130 Z" fill="${primary}" opacity="0.9"/>
    <path d="M194 95 Q218 108 214 135 L192 130 Z" fill="${primary}" opacity="0.9"/>
    <!-- Bodice -->
    <path d="M126 94 Q160 112 194 94 L192 168 L128 168 Z" fill="${primary}"/>
    <!-- Skirt -->
    <path d="${skirtPath}" fill="${primary}" opacity="0.92"/>
    <!-- Waist Ribbon & Bow -->
    <rect x="125" y="160" width="70" height="14" rx="5" fill="${accent}"/>
    <circle cx="160" cy="167" r="8" fill="#ffffff" opacity="0.9"/>
    <circle cx="160" cy="167" r="4" fill="${accent}"/>
    ${patterns[pattern] || patterns.dots}
    <text x="160" y="335" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#6b7280">${label}</text>
  </svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

const COLOR_RGB_MAP = {
  pink: [244, 51, 151],
  red: [225, 29, 72],
  blue: [37, 99, 235],
  yellow: [234, 179, 8],
  purple: [147, 51, 234],
  green: [22, 163, 74],
  peach: [251, 146, 60],
  white: [241, 245, 249]
};

const AGE_SIZES_MAP = {
  '0-2': ['0-6M', '6-12M', '1-2Y'],
  '2-5': ['2-3Y', '3-4Y', '4-5Y'],
  '5-10': ['5-6Y', '7-8Y', '9-10Y'],
  '10-15': ['10-11Y', '12-13Y', '14-15Y']
};

const INITIAL_PRODUCTS = [
  {
    id: 'lb-101',
    title: 'Blush Pink Net Bow Princess Frock',
    category: 'Party Wear',
    ageGroup: '0-2',
    sizes: ['0-6M', '6-12M', '1-2Y'],
    color: 'pink',
    price: 449,
    mrp: 899,
    rating: 4.6,
    reviews: 312,
    stock: 24,
    fabric: 'Soft Net with 100% Cotton Lining',
    description: 'Ultra-soft blush pink birthday frock with satin waist bow and breathable cotton inner lining for infants and toddlers.',
    tags: ['pink', 'frock', 'birthday', 'party', 'baby', 'infant', 'newborn', 'net', 'bow'],
    image: makeDressSvg({ bg: '#fce7f3', primary: '#f43397', accent: '#fbcfe8', style: 'frock', pattern: 'dots', label: '0–2 Years · Party Frock' })
  },
  {
    id: 'lb-102',
    title: 'Royal Red Silk Festive Lehenga Choli',
    category: 'Ethnic & Lehenga',
    ageGroup: '5-10',
    sizes: ['5-6Y', '7-8Y', '9-10Y'],
    color: 'red',
    price: 899,
    mrp: 1699,
    rating: 4.8,
    reviews: 528,
    stock: 18,
    fabric: 'Art Silk with Zari Border',
    description: 'Traditional festive lehenga choli with golden zari stripes and matching dupatta. Lightweight and comfortable for Diwali & weddings.',
    tags: ['red', 'lehenga', 'ethnic', 'wedding', 'diwali', 'traditional', 'festive'],
    image: makeDressSvg({ bg: '#ffe4e6', primary: '#e11d48', accent: '#facc15', style: 'lehenga', pattern: 'stripes', label: '5–10 Years · Ethnic Lehenga' })
  },
  {
    id: 'lb-103',
    title: 'Sky Blue Cotton Floral Summer Dress',
    category: 'Cotton Casuals',
    ageGroup: '2-5',
    sizes: ['2-3Y', '3-4Y', '4-5Y'],
    color: 'blue',
    price: 349,
    mrp: 699,
    rating: 4.4,
    reviews: 194,
    stock: 35,
    fabric: '100% Pure Combed Cotton',
    description: 'Everyday breathable summer frock in soothing sky blue with floral prints. Easy machine wash and skin-friendly.',
    tags: ['blue', 'cotton', 'summer', 'casual', 'daily', 'floral', 'toddler'],
    image: makeDressSvg({ bg: '#dbeafe', primary: '#2563eb', accent: '#93c5fd', style: 'frock', pattern: 'floral', label: '2–5 Years · Pure Cotton' })
  },
  {
    id: 'lb-104',
    title: 'Lavender Sparkle Tiered Princess Gown',
    category: 'Princess Gowns',
    ageGroup: '10-15',
    sizes: ['10-11Y', '12-13Y', '14-15Y'],
    color: 'purple',
    price: 1299,
    mrp: 2499,
    rating: 4.7,
    reviews: 410,
    stock: 14,
    fabric: 'Georgette & Sequin Tulle',
    description: 'Floor-length lavender princess evening gown designed for pre-teens and teens (10–15 years). Features shimmer stars and satin belt.',
    tags: ['purple', 'lavender', 'gown', 'princess', 'teen', 'party', 'wedding'],
    image: makeDressSvg({ bg: '#f3e8ff', primary: '#9333ea', accent: '#e9d5ff', style: 'gown', pattern: 'stars', label: '10–15 Years · Princess Gown' })
  },
  {
    id: 'lb-105',
    title: 'Sunshine Yellow Haldi & Festive Anarkali',
    category: 'Festive',
    ageGroup: '2-5',
    sizes: ['2-3Y', '3-4Y', '4-5Y'],
    color: 'yellow',
    price: 599,
    mrp: 1199,
    rating: 4.5,
    reviews: 276,
    stock: 20,
    fabric: 'Rayon Cotton Blend',
    description: 'Bright sunshine yellow festive Anarkali dress with gota patti trim. Ideal for Haldi, Navratri, and family functions.',
    tags: ['yellow', 'haldi', 'festive', 'anarkali', 'ethnic', 'toddler'],
    image: makeDressSvg({ bg: '#fef9c3', primary: '#eab308', accent: '#fef08a', style: 'lehenga', pattern: 'stripes', label: '2–5 Years · Festive Wear' })
  },
  {
    id: 'lb-106',
    title: 'Mint Green Polka Dot Cotton Sundress',
    category: 'Cotton Casuals',
    ageGroup: '0-2',
    sizes: ['0-6M', '6-12M', '1-2Y'],
    color: 'green',
    price: 299,
    mrp: 599,
    rating: 4.3,
    reviews: 158,
    stock: 42,
    fabric: 'Organic Soft Cotton',
    description: 'Gentle organic cotton sundress for baby girls with snap buttons at the back for easy dressing.',
    tags: ['green', 'mint', 'cotton', 'baby', 'infant', 'newborn', 'casual', 'polka'],
    image: makeDressSvg({ bg: '#dcfce7', primary: '#16a34a', accent: '#bbf7d0', style: 'frock', pattern: 'dots', label: '0–2 Years · Organic Cotton' })
  },
  {
    id: 'lb-107',
    title: 'Peach Satin Embroidered Birthday Gown',
    category: 'Princess Gowns',
    ageGroup: '5-10',
    sizes: ['5-6Y', '7-8Y', '9-10Y'],
    color: 'peach',
    price: 1099,
    mrp: 2199,
    rating: 4.9,
    reviews: 615,
    stock: 16,
    fabric: 'Satin & Layered Tulle',
    description: 'Bestselling peach birthday gown with floral waist applique and fluffy multi-layered tulle skirt.',
    tags: ['peach', 'orange', 'birthday', 'gown', 'princess', 'party'],
    image: makeDressSvg({ bg: '#ffedd5', primary: '#fb923c', accent: '#fed7aa', style: 'gown', pattern: 'floral', label: '5–10 Years · Birthday Gown' })
  },
  {
    id: 'lb-108',
    title: 'Indigo Denim Pinafore Dungaree Dress',
    category: 'Denim & Dungarees',
    ageGroup: '10-15',
    sizes: ['10-11Y', '12-13Y', '14-15Y'],
    color: 'blue',
    price: 749,
    mrp: 1399,
    rating: 4.5,
    reviews: 230,
    stock: 22,
    fabric: 'Soft Stretch Denim',
    description: 'Trendy indigo denim dungaree dress for 10–15 year old girls. Pairs effortlessly with white tees and sneakers.',
    tags: ['blue', 'denim', 'dungaree', 'teen', 'casual', 'western'],
    image: makeDressSvg({ bg: '#e0e7ff', primary: '#1d4ed8', accent: '#bfdbfe', style: 'frock', pattern: 'stripes', label: '10–15 Years · Denim' })
  },
  {
    id: 'lb-109',
    title: 'Ivory White Lace Baptism & Party Dress',
    category: 'Party Wear',
    ageGroup: '0-2',
    sizes: ['0-6M', '6-12M', '1-2Y'],
    color: 'white',
    price: 549,
    mrp: 999,
    rating: 4.7,
    reviews: 184,
    stock: 19,
    fabric: 'Soft Crochet Lace & Cotton',
    description: 'Delicate ivory white lace frock with pearl-inspired accents, ideal for naming ceremonies, baptisms, and photoshoots.',
    tags: ['white', 'ivory', 'lace', 'baby', 'newborn', 'party', 'photoshoot'],
    image: makeDressSvg({ bg: '#f1f5f9', primary: '#94a3b8', accent: '#e2e8f0', style: 'frock', pattern: 'dots', label: '0–2 Years · Lace Frock' })
  },
  {
    id: 'lb-110',
    title: 'Magenta Mirror-Work Garba Lehenga Set',
    category: 'Ethnic & Lehenga',
    ageGroup: '10-15',
    sizes: ['10-11Y', '12-13Y', '14-15Y'],
    color: 'pink',
    price: 1149,
    mrp: 2299,
    rating: 4.6,
    reviews: 342,
    stock: 15,
    fabric: 'Cotton Silk with Mirror Foil',
    description: 'Vibrant magenta ethnic lehenga set for teen girls with sparkling mirror-work motifs and flared skirt.',
    tags: ['pink', 'magenta', 'lehenga', 'garba', 'navratri', 'teen', 'ethnic'],
    image: makeDressSvg({ bg: '#fdf2f8', primary: '#db2777', accent: '#fde047', style: 'lehenga', pattern: 'stars', label: '10–15 Years · Festive Lehenga' })
  },
  {
    id: 'lb-111',
    title: 'Cherry Red Velvet Winter Party Frock',
    category: 'Party Wear',
    ageGroup: '2-5',
    sizes: ['2-3Y', '3-4Y', '4-5Y'],
    color: 'red',
    price: 649,
    mrp: 1299,
    rating: 4.8,
    reviews: 289,
    stock: 25,
    fabric: 'Plush Micro Velvet',
    description: 'Warm and rich cherry red velvet party dress with shimmer bow, perfect for Christmas and winter birthdays.',
    tags: ['red', 'velvet', 'winter', 'christmas', 'party', 'frock', 'toddler'],
    image: makeDressSvg({ bg: '#ffe4e6', primary: '#be123c', accent: '#fda4af', style: 'frock', pattern: 'stars', label: '2–5 Years · Velvet Party' })
  },
  {
    id: 'lb-112',
    title: 'Emerald Green Silk Pattu Pavadai Set',
    category: 'Festive',
    ageGroup: '5-10',
    sizes: ['5-6Y', '7-8Y', '9-10Y'],
    color: 'green',
    price: 799,
    mrp: 1499,
    rating: 4.9,
    reviews: 472,
    stock: 21,
    fabric: 'Soft Jacquard Silk',
    description: 'Classic South Indian traditional Pattu Pavadai in emerald green with golden temple border.',
    tags: ['green', 'pattu', 'pavadai', 'traditional', 'festive', 'silk', 'ethnic'],
    image: makeDressSvg({ bg: '#dcfce7', primary: '#15803d', accent: '#facc15', style: 'lehenga', pattern: 'stripes', label: '5–10 Years · Pattu Pavadai' })
  },
  {
    id: 'lb-113',
    title: 'Rose Pink Pleated Teen Midi Party Dress',
    category: 'Party Wear',
    ageGroup: '10-15',
    sizes: ['10-11Y', '12-13Y', '14-15Y'],
    color: 'pink',
    price: 849,
    mrp: 1599,
    rating: 4.7,
    reviews: 265,
    stock: 17,
    fabric: 'Soft Crepe Georgette',
    description: 'Chic rose pink midi dress with pleated flare and pearl belt tailored for 10 to 15-year-old girls.',
    tags: ['pink', 'midi', 'teen', 'party', 'western', 'birthday', 'frock'],
    image: makeDressSvg({ bg: '#fce7f3', primary: '#ec4899', accent: '#fbcfe8', style: 'gown', pattern: 'dots', label: '10–15 Years · Teen Party' })
  },
  {
    id: 'lb-114',
    title: 'Buttercup Yellow Cotton Ruffle Play Frock',
    category: 'Cotton Casuals',
    ageGroup: '5-10',
    sizes: ['5-6Y', '7-8Y', '9-10Y'],
    color: 'yellow',
    price: 399,
    mrp: 799,
    rating: 4.5,
    reviews: 211,
    stock: 30,
    fabric: '100% Breathable Muslin Cotton',
    description: 'Cheerful yellow summer casual dress with flutter sleeves and side pockets for school outings and playdates.',
    tags: ['yellow', 'cotton', 'casual', 'summer', 'daily', 'frock'],
    image: makeDressSvg({ bg: '#fef9c3', primary: '#ca8a04', accent: '#fde047', style: 'frock', pattern: 'floral', label: '5–10 Years · Cotton Casual' })
  }
];

// Default seeded accounts (Admin + Demo Customer)
const DEFAULT_USERS = [
  {
    id: 'usr-admin-1',
    name: 'naina14_craftique Admin',
    identifier: 'admin@naina14craftique.com',
    email: 'admin@naina14craftique.com',
    phone: '9999999999',
    passwordHash: 'Admin@123',
    role: 'admin',
    verified: true,
    createdAt: '01 Dec 2026',
    savedAddress: {
      name: 'naina14_craftique HQ',
      phone: '9999999999',
      address: 'Indiranagar 100 Feet Road',
      landmark: 'Near Metro Station',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
      lat: 12.9784,
      lng: 77.6408
    }
  },
  {
    id: 'usr-cust-1',
    name: 'Priya Sharma',
    identifier: 'priya@example.com',
    email: 'priya@example.com',
    phone: '9876543210',
    passwordHash: 'Priya@123',
    role: 'customer',
    verified: true,
    createdAt: '05 Dec 2026',
    savedAddress: {
      name: 'Priya Sharma',
      phone: '9876543210',
      address: 'Flat 204, Rose Residency, MG Road',
      landmark: 'Opposite Central Mall',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
      lat: 12.9756,
      lng: 77.6066
    }
  }
];

// Sample initial orders so Admin Dashboard has live data immediately
const INITIAL_ORDERS = [
  {
    id: 'LB482910',
    date: '11 Dec 2026',
    deliveryDate: '15 Dec 2026',
    customer: 'Priya Sharma',
    phone: '9876543210',
    email: 'priya@example.com',
    address: 'Flat 204, Rose Residency, MG Road, Bengaluru, Karnataka - 560001',
    location: {
      lat: 12.9756,
      lng: 77.6066,
      mapsUrl: 'https://www.google.com/maps?q=12.9756,77.6066'
    },
    paymentMethod: 'Cash on Delivery',
    paymentStatus: 'Pay on Delivery (COD)',
    paymentRef: 'COD-482910',
    deliveryOtp: '4829',
    deliveryStatus: 'Out for Delivery',
    otpVerified: false,
    deliveredAt: null,
    userId: 'usr-cust-1',
    total: 1348,
    items: [
      { title: 'Blush Pink Net Bow Princess Frock', size: '1-2Y', qty: 1, price: 449 },
      { title: 'Royal Red Silk Festive Lehenga Choli', size: '7-8Y', qty: 1, price: 899 }
    ]
  },
  {
    id: 'LB391045',
    date: '08 Dec 2026',
    deliveryDate: '12 Dec 2026',
    customer: 'Priya Sharma',
    phone: '9876543210',
    email: 'priya@example.com',
    address: 'Flat 204, Rose Residency, MG Road, Bengaluru, Karnataka - 560001',
    location: {
      lat: 12.9756,
      lng: 77.6066,
      mapsUrl: 'https://www.google.com/maps?q=12.9756,77.6066'
    },
    paymentMethod: 'PhonePe',
    paymentStatus: 'Paid via PhonePe UPI',
    paymentRef: 'PP982341772',
    deliveryOtp: '7315',
    deliveryStatus: 'Delivered',
    otpVerified: true,
    deliveredAt: '12/12/2026, 2:15 pm',
    userId: 'usr-cust-1',
    total: 1299,
    items: [
      { title: 'Lavender Sparkle Tiered Princess Gown', size: '12-13Y', qty: 1, price: 1299 }
    ]
  }
];
