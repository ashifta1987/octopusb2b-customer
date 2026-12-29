"use client";
import {RestartStore} from "@/components/store-builder/RestartStore";

export default function Stage(){

 return <main className="customer-content mx-auto max-w-xl p-4"><h1>Staging · 11 synthetic products</h1><p>Test confirmation only. No account or publication is connected.</p>
 <RestartStore revision={9} publishedAt="2026-01-01" count={11} disabled={false} current="Example Home"/></main>
}