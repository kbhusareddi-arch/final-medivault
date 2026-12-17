import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Send, Bot, User } from "lucide-react";
import { toast } from "sonner";
import { askAssistant } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Summarise my medical history.",
  "Explain my latest blood report.",
  "What does my prescription mean?",
  "When is my next follow-up?",
];

export function AssistantChat({ patientId }: { patientId: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const ask = useServerFn(askAssistant);

  const mutation = useMutation({
    mutationFn: (next: Msg[]) => ask({ data: { patientId, messages: next } }),
    onSuccess: (result) => setMessages((prev) => [...prev, { role: "assistant", content: result.reply }]),
    onError: (error: Error) => toast.error(error.message),
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, mutation.isPending]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || mutation.isPending) return;
    const next = [...messages, { role: "user" as const, content: trimmed }];
    setMessages(next);
    setInput("");
    mutation.mutate(next);
  }

  return (
    <section className="glass-card flex h-[32rem] flex-col p-4">
      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <span className="gradient-brand flex size-12 items-center justify-center rounded-2xl">
              <Bot className="size-6 text-primary-foreground" />
            </span>
            <div>
              <p className="font-semibold">Ask about your health record</p>
              <p className="text-sm text-muted-foreground">
                The assistant only reads your own records.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s} variant="outline" size="sm" onClick={() => send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex gap-3 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
            <span
              className={`flex size-8 shrink-0 items-center justify-center rounded-full ${
                m.role === "user" ? "bg-secondary" : "gradient-brand"
              }`}
            >
              {m.role === "user" ? (
                <User className="size-4" />
              ) : (
                <Bot className="size-4 text-primary-foreground" />
              )}
            </span>
            <div
              className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${
                m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"
              }`}
            >
              {m.content}
            </div>
          </div>
        ))}

        {mutation.isPending && (
          <p className="text-sm text-muted-foreground">MediVault assistant is thinking…</p>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <Input
          value={input}
          maxLength={1000}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a question about your health…"
        />
        <Button type="submit" size="icon" disabled={mutation.isPending}>
          <Send className="size-4" />
        </Button>
      </form>
    </section>
  );
}
