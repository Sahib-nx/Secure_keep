"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Copy, KeyRound, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { useCopy } from "@/hooks/use-copy";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  generatePassphrase,
  generatePassword,
  passphraseEntropy,
  passwordEntropy,
  type PassphraseOptions,
  type PasswordOptions,
} from "@/lib/password/generator";
import { cn } from "@/lib/utils";

type SetKey = "uppercase" | "lowercase" | "numbers" | "symbols";

const CHARSET_ROWS: Array<{ key: SetKey; label: string; hint: string }> = [
  { key: "uppercase", label: "Uppercase letters", hint: "A–Z" },
  { key: "lowercase", label: "Lowercase letters", hint: "a–z" },
  { key: "numbers", label: "Numbers", hint: "0–9" },
  { key: "symbols", label: "Symbols", hint: "! @ # $ % …" },
];

function strengthFor(bits: number): { label: string; bars: number; barClass: string; textClass: string } {
  if (bits < 40) return { label: "Weak", bars: 1, barClass: "bg-destructive", textClass: "text-destructive" };
  if (bits < 60) return { label: "Fair", bars: 2, barClass: "bg-warning", textClass: "text-warning" };
  if (bits < 80) return { label: "Strong", bars: 3, barClass: "bg-primary", textClass: "text-primary" };
  return { label: "Excellent", bars: 4, barClass: "bg-success", textClass: "text-success" };
}

function EntropyMeter({ bits }: { bits: number }) {
  const s = strengthFor(bits);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-200", i < s.bars ? s.barClass : "bg-muted")} />
          ))}
        </div>
        <span className={cn("shrink-0 text-[12px] font-medium", s.textClass)}>{s.label}</span>
      </div>
      <p className="text-[12.5px] text-muted-foreground" aria-live="polite">
        Estimated entropy: <span className="font-medium text-foreground">~{Math.round(bits)} bits</span>
        <span className="hidden sm:inline"> · Randomly generated, so the estimate is reliable.</span>
      </p>
    </div>
  );
}

function OptionRow({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background/40 px-4 py-3">
      <label htmlFor={id} className={cn("min-w-0 cursor-pointer", disabled && "cursor-not-allowed")}>
        <span className="block text-sm font-medium text-foreground">{label}</span>
        <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{hint}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

export default function GeneratorPage() {
  const { copy } = useCopy();
  const [tab, setTab] = React.useState("password");
  const [pwOpts, setPwOpts] = React.useState<PasswordOptions>({ ...DEFAULT_PASSWORD_OPTIONS });
  const [passOpts, setPassOpts] = React.useState<PassphraseOptions>({ ...DEFAULT_PASSPHRASE_OPTIONS });
  const [password, setPassword] = React.useState(() => generatePassword(DEFAULT_PASSWORD_OPTIONS));
  const [passphrase, setPassphrase] = React.useState(() => generatePassphrase(DEFAULT_PASSPHRASE_OPTIONS));

  const enabledCount = [pwOpts.uppercase, pwOpts.lowercase, pwOpts.numbers, pwOpts.symbols].filter(Boolean).length;

  React.useEffect(() => {
    try {
      setPassword(generatePassword(pwOpts));
    } catch {
      setPassword("");
    }
  }, [pwOpts]);

  React.useEffect(() => {
    setPassphrase(generatePassphrase(passOpts));
  }, [passOpts]);

  const setPw = <K extends keyof PasswordOptions>(key: K, value: PasswordOptions[K]) => {
    setPwOpts((prev) => ({ ...prev, [key]: value }));
  };

  const setPass = <K extends keyof PassphraseOptions>(key: K, value: PassphraseOptions[K]) => {
    setPassOpts((prev) => ({ ...prev, [key]: value }));
  };

  const pwBits = passwordEntropy(pwOpts);
  const passBits = passphraseEntropy(passOpts);
  const output = tab === "password" ? password : passphrase;
  const outputLabel = tab === "password" ? "Generated password" : "Generated passphrase";

  return (
    <div>
      <PageHeader
        eyebrow="Local tool"
        title="Password Generator"
        description="Create strong, random passwords and memorable passphrases. Everything is generated in your browser."
      />

      <div className="grid items-start gap-5 lg:grid-cols-[1.02fr_0.98fr]">
        {/* Output */}
        <Card className="overflow-hidden">
          <CardContent className="pt-5 sm:pt-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  {tab === "password" ? <KeyRound className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
                </span>
                <span className="text-[13px] font-semibold text-foreground">{outputLabel}</span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-success" /> Generated locally
              </span>
            </div>

            <div className="mt-4 flex min-h-[116px] items-center rounded-xl border border-border bg-muted/55 px-4 py-4 sm:min-h-[128px] sm:px-5">
              <p
                className="w-full select-all break-all font-mono text-[19px] font-medium leading-[1.6] tracking-[0.01em] text-foreground sm:text-[22px]"
                aria-label={outputLabel}
                aria-live="polite"
              >
                {output || "—"}
              </p>
            </div>

            <div className="mt-4 flex gap-2">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => {
                  if (tab === "password") setPassword(generatePassword(pwOpts));
                  else setPassphrase(generatePassphrase(passOpts));
                }}
              >
                <RefreshCw /> Regenerate
              </Button>
              <Button
                type="button"
                className="flex-1"
                onClick={() =>
                  void copy(output, tab === "password" ? "Password copied" : "Passphrase copied", { sensitive: true })
                }
              >
                <Copy /> Copy
              </Button>
            </div>

            <div className="mt-5">
              {tab === "password" ? <p className="sr-only">Strength estimate</p> : null}
              <EntropyMeter bits={tab === "password" ? pwBits : passBits} />
            </div>

            <div className="mt-5 flex items-start gap-2.5 rounded-xl bg-muted/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                Built with your browser&apos;s cryptographically secure random generator. Nothing is sent to the server
                and nothing is saved automatically. Paste it into a new credential when you are ready.
              </span>
            </div>

            <Button asChild variant="outline" className="mt-4 w-full">
              <Link href="/app/vault/new">
                Use it in a new credential <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>

        {/* Controls */}
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="password">Password</TabsTrigger>
                <TabsTrigger value="passphrase">Passphrase</TabsTrigger>
              </TabsList>

              <TabsContent value="password" className="space-y-5">
                <div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <Label htmlFor="pw-length" className="text-sm">Length</Label>
                      <p className="mt-1 text-[12.5px] text-muted-foreground">Longer is stronger. 16 or more is a good default.</p>
                    </div>
                    <span className="rounded-lg bg-muted px-2.5 py-1 font-mono text-[15px] font-semibold text-foreground">
                      {pwOpts.length}
                    </span>
                  </div>
                  <input
                    id="pw-length"
                    type="range"
                    min={8}
                    max={64}
                    step={1}
                    value={pwOpts.length}
                    onChange={(e) => setPw("length", Number(e.target.value))}
                    className="mt-4 h-2 w-full cursor-pointer accent-[var(--primary)]"
                    aria-valuetext={`${pwOpts.length} characters`}
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                    <span>8</span><span>64</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[12, 16, 20, 24, 32].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setPw("length", n)}
                        className={cn(
                          "h-9 rounded-lg border px-3 text-[12.5px] font-medium transition-colors",
                          pwOpts.length === n
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Character types</p>
                  {CHARSET_ROWS.map((row) => (
                    <OptionRow
                      key={row.key}
                      id={`charset-${row.key}`}
                      label={row.label}
                      hint={row.hint}
                      checked={pwOpts[row.key]}
                      onChange={(checked) => setPw(row.key, checked)}
                      disabled={pwOpts[row.key] && enabledCount === 1}
                    />
                  ))}
                </div>

                <OptionRow
                  id="exclude-ambiguous"
                  label="Exclude ambiguous characters"
                  hint="Leaves out I, l, 1, O, 0, and o so the password is easier to type."
                  checked={pwOpts.excludeAmbiguous}
                  onChange={(checked) => setPw("excludeAmbiguous", checked)}
                />
              </TabsContent>

              <TabsContent value="passphrase" className="space-y-5">
                <div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <Label htmlFor="pass-words" className="text-sm">Number of words</Label>
                      <p className="mt-1 text-[12.5px] text-muted-foreground">Words are chosen from the EFF large word list (7,776 words).</p>
                    </div>
                    <span className="rounded-lg bg-muted px-2.5 py-1 font-mono text-[15px] font-semibold text-foreground">
                      {passOpts.words}
                    </span>
                  </div>
                  <input
                    id="pass-words"
                    type="range"
                    min={4}
                    max={10}
                    step={1}
                    value={passOpts.words}
                    onChange={(e) => setPass("words", Number(e.target.value))}
                    className="mt-4 h-2 w-full cursor-pointer accent-[var(--primary)]"
                    aria-valuetext={`${passOpts.words} words`}
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                    <span>4 words</span><span>10 words</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pass-separator" className="text-sm">Separator</Label>
                  <Select id="pass-separator" value={passOpts.separator} onChange={(e) => setPass("separator", e.target.value)}>
                    <option value="-">Hyphen ( - )</option>
                    <option value=".">Dot ( . )</option>
                    <option value="_">Underscore ( _ )</option>
                    <option value=" ">Space</option>
                    <option value=",">Comma ( , )</option>
                  </Select>
                </div>

                <OptionRow
                  id="pass-capitalize"
                  label="Capitalize each word"
                  hint="Makes the phrase easier to read and type."
                  checked={passOpts.capitalize}
                  onChange={(checked) => setPass("capitalize", checked)}
                />
                <OptionRow
                  id="pass-number"
                  label="Include a number"
                  hint="Adds one random digit to a random word."
                  checked={passOpts.includeNumber}
                  onChange={(checked) => setPass("includeNumber", checked)}
                />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
