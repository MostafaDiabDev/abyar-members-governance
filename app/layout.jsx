import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './globals.css';
import {connection} from 'next/server';
export const metadata={title:'أبيار | منصة الأعضاء والحوكمة',description:'منصة أبيار الخاصة بالأعضاء',robots:{index:false,follow:false}};
// Rendered per request so that each response carries its own CSP nonce.
export default async function RootLayout({children}){await connection();return <html lang="ar" dir="rtl"><body>{children}</body></html>;}
