import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import HelpChat from "@/components/help/HelpChat";
import { turnstileSiteKey } from "@/lib/turnstile";
import { COMPANY } from "@/lib/legal";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL('https://www.autobnbs.com'),
  title: {
    default: "AutoBNBs: Airbnb Management & Host Tools",
    template: "%s | AutoBNBs",
  },
  description:
    "AutoBNBs helps every Airbnb host. We manage properties end to end for new hosts, and Host Tools automates cleaning, drafts guest replies and upgrades listings for hosts who'd rather stay in control.",
  keywords: [
    "Airbnb management service",
    "short-term rental management",
    "Airbnb property management",
    "vacation rental management",
    "Airbnb automation",
    "passive income Airbnb",
    "property management for Airbnb hosts",
    "Airbnb host tools",
    "Airbnb cleaning scheduler",
    "AI guest replies Airbnb",
  ],
  openGraph: {
    type: "website",
    locale: "en",
    siteName: "AutoBNBs",
    title: "AutoBNBs: Airbnb Management & Host Tools",
    description:
      "AutoBNBs helps every Airbnb host. We manage properties end to end for new hosts, and Host Tools automates cleaning, drafts guest replies and upgrades listings for hosts who'd rather stay in control.",
    images: [
      {
        url: '/logoman.png',
        width: 800,
        height: 400,
        alt: 'AutoBNBs: Airbnb Management & Host Tools',
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AutoBNBs: Airbnb Management & Host Tools",
    description:
      "AutoBNBs helps every Airbnb host. We manage properties end to end for new hosts, and Host Tools automates cleaning, drafts guest replies and upgrades listings for hosts who'd rather stay in control.",
    images: ['/logoman.png'],
  },
  robots: {
    index: true,
    follow: true,
  },
  themeColor: '#FFDEF0',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="scroll-smooth">
      {/* Cloudflare Turnstile's site key (public by design), for the bot check
          on the sign-in and support forms (components/TurnstileWidget.tsx). */}
      <head>{turnstileSiteKey() && <meta name="turnstile-site-key" content={turnstileSiteKey()!} />}</head>
      <body
        className={`${inter.variable} ${plusJakarta.variable} font-sans bg-navy-900 text-gray-800 antialiased`}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "LocalBusiness",
              "name": "AutoBNBs",
              "description": "Airbnb property management for new hosts, and Host Tools software for hosts who run their own listings",
              "url": "https://www.autobnbs.com",
              "email": "contact@autobnbs.com",
              "telephone": "+64223682143",
              "address": {
                "@type": "PostalAddress",
                "streetAddress": COMPANY.address.street,
                "addressLocality": COMPANY.address.locality,
                "postalCode": COMPANY.address.postcode,
                "addressCountry": COMPANY.address.country,
              },
              "serviceType": "Short-Term Rental Property Management",
              "areaServed": "Worldwide",
              "priceRange": "15%-20% of booking revenue",
            }),
          }}
        />
        <Navbar />
        <main>{children}</main>
        <Footer />
        <HelpChat />
      </body>
    </html>
  );
}
