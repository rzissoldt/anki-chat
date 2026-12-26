import { classifyPracticeDirection } from "@/lib/chat/classify-practice-direction";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const messagePartSchema = z.object({
  type: z.string().optional(),
  text: z.string().optional(),
  toolName: z.string().optional(),
});

const messageSchema = z.object({
  role: z.string().optional(),
  parts: z.array(messagePartSchema).optional(),
});

const requestSchema = z.object({
  messages: z.array(messageSchema).min(1).max(200),
});

export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "messages are required" }, { status: 400 });
  }

  try {
    const direction = await classifyPracticeDirection(parsed.data.messages, request.signal);
    return Response.json({ direction });
  } catch (error) {
    console.error("Practice direction API failed:", error);
    return Response.json({ direction: null });
  }
}
