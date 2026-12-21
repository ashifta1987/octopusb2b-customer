"use client";

import {useId, useState} from "react";
import {estimate, hundredths} from "./margin";
import styles from "./PriceChecker.module.css";

const money = (cents: number) => (cents / 100).toLocaleString("en-US", {
  style:"currency", currency:"USD", minimumFractionDigits:2,
});
const percent = (n: number) => n.toLocaleString("en-US",{maximumFractionDigits:2}) + "%";

function Field({label, value, set, unit = "$"}: {
  label: string; value: string; set: (s: string) => void; unit?: string;
}) {
  return <label className={styles.field}>{label}
    <span><i aria-hidden>{unit}</i>
      <input aria-label={label} inputMode="decimal" autoComplete="off" value={value}
        placeholder="0" onChange={e => set(e.target.value)} />
    </span>
  </label>;
}

function SellingPrice({value, set}: {value:string; set:(value:string)=>void}) {
  const id = useId();
  const cents = hundredths(value, true);
  const canRaise = cents < 999999999;
  const canLower = cents > 1;
  function step(up: boolean) {
    if (up ? canRaise : canLower) set(((cents + (up ? 1 : -1))/100).toFixed(2));
  }
  return <div className={styles.field}>
    <label htmlFor={id}>Selling price (USD)</label>
    <span className={styles.stepper}>
      <i aria-hidden>$</i>
      <input id={id} inputMode="decimal" autoComplete="off" value={value}
        placeholder="0.00" onChange={e=>set(e.target.value)}
        onKeyDown={e=>{
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          step(e.key === "ArrowUp");
        }}/>
      {[true,false].map(up=>{
        const label = (up ? "Increase" : "Decrease") + " selling price by $0.01";
        return <button key={label} type="button" title={label} aria-label={label}
          disabled={up ? !canRaise : !canLower} onClick={()=>step(up)}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d={up ? "M4 13l6-6 6 6" : "M4 7l6 6 6-6"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </button>;
      })}
    </span>
  </div>;
}

export default function PriceChecker({landed}: {landed: number | null}) {
  const [target, setTarget] = useState(true);
  const [goal, setGoal] = useState("30");
  const [sale, setSale] = useState("");
  const [rate, setRate] = useState("");
  const [ads, setAds] = useState("");
  const [other, setOther] = useState("");
  if (landed == null) return <p>Choose a service with a landed price to calculate profit.</p>;
  const result = estimate(landed, target, target ? goal : sale, rate, ads, other);
  const r = result.price == null ? null : result;
  const status = !r ? undefined : r.profit < 0 ? "Loss" : r.profit > 0 ? "Profit" : "Break-even";
  function changeMode(next: boolean) {
    if (!next && target && r) setSale((r.price/100).toFixed(2));
    setTarget(next);
  }
  return <section aria-label="Price checker and margin calculator" className={styles.tool}>
    <div className={styles.header}>
      <div><strong>Price checker</strong><span>USD per piece</span></div>
      <div className={styles.tabs} role="group" aria-label="Calculation mode">
        <button type="button" aria-pressed={target} onClick={()=>changeMode(true)}>Find a price</button>
        <button type="button" aria-pressed={!target} onClick={()=>changeMode(false)}>Check margin</button>
      </div>
      <button type="button" onClick={() => {
        setTarget(true); setGoal("30"); setSale(""); setRate(""); setAds(""); setOther("");
      }}>Reset</button>
    </div>
    <div className={styles.layout}>
      <div className={styles.controls}>
        {target ? <Field label="Target margin (%)" unit="%" value={goal} set={setGoal}/> :
          <SellingPrice value={sale} set={setSale}/>}
        {target && <div className={styles.presets}>
          {[20,30,40,50].map(n=><button type="button" key={n} aria-pressed={goal===String(n)}
            onClick={()=>setGoal(String(n))}>{n}%</button>)}
        </div>}
        <div className={styles.costs}>
          <Field label="Selling fee (%)" value={rate} set={setRate} unit="%"/>
          <Field label="Ad cost ($)" value={ads} set={setAds}/>
          <Field label="Other costs ($)" value={other} set={setOther}/>
        </div>
        <p>Blank costs count as zero. Include any duties you pay under other costs.</p>
      </div>
      <div className={styles.summary} data-status={status} aria-live="polite" aria-atomic="true">
        {!r ? <p role="alert">{result.error}</p> : <>
          <div className={styles.hero}>
            <div className={styles.caption}>
              <span>{target ? "Suggested selling price" : "Selling price"}</span>
              <b>{status}</b>
            </div>
            <strong>{money(r.price)}</strong>
            <div className={styles.metrics}>
              <div><span>{status === "Loss" ? "Estimated loss" : status === "Profit" ? "Estimated profit" : "Net result"}</span>
                <b>{money(r.profit)}</b></div>
              <div><span>Margin</span><b>{percent(r.margin)}</b></div>
            </div>
          </div>
          <div className={styles.details}>
            {status === "Loss" ? <p>Raise your price by {money(r.breakEven-r.price)} to cover costs.</p> :
              <div className={styles.bar} aria-hidden>
                {[landed,r.fees,r.advertising+r.extra,r.profit].map((v,i)=>
                  <span key={i} style={{width:(100*v/r.price)+"%"}}/>)}
              </div>}
            <dl>
              <div><dt>Landed cost</dt><dd>{money(landed)}</dd></div>
              <div><dt>Selling fee</dt><dd>{money(r.fees)}</dd></div>
              <div><dt>Ads &amp; other costs</dt><dd>{money(r.advertising+r.extra)}</dd></div>
              <div><dt>{status === "Break-even" ? "Net result" : status}</dt><dd>{money(r.profit)}</dd></div>
              <div><dt>Break-even price</dt><dd>{money(r.breakEven)}</dd></div>
            </dl>
          </div>
        </>}
      </div>
    </div>
  </section>;
}
