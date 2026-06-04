import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

const CREDENTIALS_DIR = path.join(process.cwd(), "AI Models");
const CREDENTIALS_FILE = path.join(CREDENTIALS_DIR, "AI-model-auth");

export async function GET() {
  try {
    const data = await fs.readFile(CREDENTIALS_FILE, "utf-8");
    const credentials = JSON.parse(data);

    return NextResponse.json({
      success: true,
      credentials: {
        baseUrl: credentials.baseUrl || "",
        apiKey: credentials.apiKey || "",
        modelName: credentials.modelName || "",
        maxTokens: credentials.maxTokens || 100,
      },
      savedAt: credentials.savedAt,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json(
        { error: "No saved credentials found. Please save credentials first." },
        { status: 404 }
      );
    }

    console.error("[v0] Load credentials error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to load credentials",
      },
      { status: 500 }
    );
  }
}
