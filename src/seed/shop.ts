import type { ShopProfile } from "@/domain/shop";
import type { Channel, Product, Role } from "@/domain/types";

/** Tidewater Bikes does not exist. Its bikes, prices, people and customers are invented. */
export const SHOP: ShopProfile = {
  name: "Tidewater Bikes",
  about: "An e-bike shop on Marine Terrace in Fremantle, Western Australia. We sell six models of our own. The rider's height decides whether a frame fits, so ask for it before recommending one.",
  currency: "AUD",
  timeZone: "Australia/Perth",
  deliveryFee: 90,
  visitName: "test ride",
  bookingDays: [2, 3, 4, 5, 6],
  bookingTimes: ["10:00", "11:30", "14:00", "15:30"],
};

/** Tuesday morning in the shop. Every demo starts here, so recorded answers about free times stay true. */
export const DEMO_START = new Date("2027-02-02T09:12:00+08:00");

export const PEOPLE: readonly { name: string; role: Role }[] = [
  { name: "Mara Lindqvist", role: "admin" },
  { name: "Jonah Pike", role: "agent" },
  { name: "Aisha Rahman", role: "agent" },
];

export const ACCOUNTS: readonly { channel: Channel; name: string }[] = [
  { channel: "whatsapp", name: "+61 8 5550 0142" },
  { channel: "instagram", name: "@tidewaterbikes" },
  { channel: "messenger", name: "Tidewater Bikes" },
];

export const PRODUCTS: readonly Product[] = [
  {
    sku: "HARBOUR",
    name: "Harbour",
    summary: "City commuter with mudguards, lights and a rack",
    price: 2890,
    details: [
      { label: "Good for", value: "commuting" },
      { label: "Range", value: "90 km" },
      { label: "Weight", value: "22 kg" },
      { label: "Rider", value: "160 to 192 cm" },
    ],
    stock: 6,
  },
  {
    sku: "HARBOUR-LOW",
    name: "Harbour Low",
    summary: "The Harbour with a low step-through frame",
    price: 2990,
    details: [
      { label: "Good for", value: "commuting" },
      { label: "Range", value: "85 km" },
      { label: "Weight", value: "22 kg" },
      { label: "Rider", value: "148 to 178 cm" },
    ],
    stock: 4,
  },
  {
    sku: "FERRY",
    name: "Ferry",
    summary: "Folds in fifteen seconds and fits under a desk",
    price: 2190,
    details: [
      { label: "Good for", value: "commuting, small spaces" },
      { label: "Range", value: "45 km" },
      { label: "Weight", value: "17 kg" },
      { label: "Rider", value: "145 to 186 cm" },
    ],
    stock: 9,
  },
  {
    sku: "BREEZE",
    name: "Breeze",
    summary: "Light enough to carry up the stairs",
    price: 3650,
    details: [
      { label: "Good for", value: "commuting, small spaces" },
      { label: "Range", value: "60 km" },
      { label: "Weight", value: "15 kg" },
      { label: "Rider", value: "158 to 190 cm" },
    ],
    stock: 3,
  },
  {
    sku: "JETTY",
    name: "Jetty",
    summary: "Longtail cargo bike with room for two children or 80 kg on the back",
    price: 5490,
    details: [
      { label: "Good for", value: "family" },
      { label: "Range", value: "70 km" },
      { label: "Weight", value: "31 kg" },
      { label: "Rider", value: "155 to 195 cm" },
    ],
    stock: 2,
  },
  {
    sku: "DUNE",
    name: "Dune",
    summary: "Full-suspension trail bike with a quiet mid-drive motor",
    price: 4350,
    details: [
      { label: "Good for", value: "trails" },
      { label: "Range", value: "80 km" },
      { label: "Weight", value: "23 kg" },
      { label: "Rider", value: "164 to 196 cm" },
    ],
    stock: 0,
  },
];

export const FAQS: readonly { topic: string; question: string; answer: string }[] = [
  { topic: "opening_hours", question: "When are you open?", answer: "Tuesday to Saturday, 9 am to 5 pm. Closed on Sunday and Monday." },
  { topic: "test_rides", question: "Can I try a bike?", answer: "Yes. Test rides are free, take about 45 minutes and start at the shop on Marine Terrace. Bring a photo ID. We lend helmets." },
  { topic: "delivery", question: "Do you deliver?", answer: "Delivery in the Perth metro area, Joondalup and Mandurah included, costs A$90 and takes 3 to 5 working days. The bike arrives assembled. Pickup is free." },
  { topic: "warranty", question: "What does the warranty cover?", answer: "Two years on the motor, battery and electronics, five years on the frame. Brake pads, tyres and chains are wear parts and not covered." },
  { topic: "returns", question: "Can I return a bike?", answer: "Within 14 days, with less than 50 km ridden and no damage. A person in the shop arranges every return." },
  { topic: "finance", question: "Can I pay in parts?", answer: "Yes. 12 monthly payments at 0% interest on bikes over A$2,000, after a credit check in the shop." },
  { topic: "prices", question: "Is there a discount?", answer: "Our prices are fixed and the same for everyone. We do not negotiate or match prices." },
  { topic: "battery", question: "How long does charging take?", answer: "Four to five hours from empty. The battery comes off the bike, so it can charge indoors. Expect about 800 full charges before it holds noticeably less." },
  { topic: "servicing", question: "Do you service bikes?", answer: "The first service, after about 300 km, is free. Later services cost A$120. Problems with a bike we sold go to the workshop first." },
];

export const POSTS: readonly { channel: Channel; sku: string; caption: string }[] = [
  { channel: "instagram", sku: "JETTY", caption: "School run, sorted. The Jetty carries two kids and the bags." },
  { channel: "messenger", sku: "BREEZE", caption: "Third floor, no lift? The Breeze weighs 15 kg." },
];

export const COMMENT_KEYWORDS = ["price", "how much", "cost", "$"];
