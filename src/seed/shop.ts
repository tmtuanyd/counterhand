import type { Channel, Product, Role } from "@/domain/types";

/** Tidewater Bikes does not exist. Its bikes, prices, people and customers are invented. */
export const SHOP_NAME = "Tidewater Bikes";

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
  { sku: "HARBOUR", name: "Harbour", summary: "City commuter with mudguards, lights and a rack", price: 2890, rangeKm: 90, weightKg: 22, heightMinCm: 160, heightMaxCm: 192, uses: ["commuting"], stock: 6 },
  { sku: "HARBOUR-LOW", name: "Harbour Low", summary: "The Harbour with a low step-through frame", price: 2990, rangeKm: 85, weightKg: 22, heightMinCm: 148, heightMaxCm: 178, uses: ["commuting"], stock: 4 },
  { sku: "FERRY", name: "Ferry", summary: "Folds in fifteen seconds and fits under a desk", price: 2190, rangeKm: 45, weightKg: 17, heightMinCm: 145, heightMaxCm: 186, uses: ["commuting", "small spaces"], stock: 9 },
  { sku: "BREEZE", name: "Breeze", summary: "Light enough to carry up the stairs", price: 3650, rangeKm: 60, weightKg: 15, heightMinCm: 158, heightMaxCm: 190, uses: ["commuting", "small spaces"], stock: 3 },
  { sku: "JETTY", name: "Jetty", summary: "Longtail cargo bike with room for two children or 80 kg on the back", price: 5490, rangeKm: 70, weightKg: 31, heightMinCm: 155, heightMaxCm: 195, uses: ["family"], stock: 2 },
  { sku: "DUNE", name: "Dune", summary: "Full-suspension trail bike with a quiet mid-drive motor", price: 4350, rangeKm: 80, weightKg: 23, heightMinCm: 164, heightMaxCm: 196, uses: ["trails"], stock: 0 },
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

/** Template texts have to be approved by Meta before they can be sent. */
export const FOLLOW_UP_TEMPLATE = "quiet_lead_followup";
