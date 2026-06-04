import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

const CREDENTIALS_DIR = path.join(process.cwd(), "AI Models");
const CREDENTIALS_FILE = path.join(CREDENTIALS_DIR, "AI-model-auth");

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { baseUrl, apiKey, modelName, maxTokens } = body;

    if (!baseUrl || !modelName) {
      return NextResponse.json(
        { error: "baseUrl and modelName are required" },
        { status: 400 }
      );
    }

    // Ensure the "AI Models" directory exists
    try {
      await fs.mkdir(CREDENTIALS_DIR, { recursive: true });
    } catch (err) {
      // Directory might already exist, ignore
    }

    // Write credentials as JSON
    const credentials = {
      baseUrl,
      apiKey: apiKey || "",
      modelName,
      maxTokens: maxTokens || 100,
      savedAt: new Date().toISOString(),
    };

    await fs.writeFile(CREDENTIALS_FILE, JSON.stringify(credentials, null, 2), "utf-8");

    return NextResponse.json({
      success: true,
      message: "Credentials saved successfully",
      path: CREDENTIALS_FILE,
    });
  } catch (error) {
    console.error("[v0] Save credentials error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to save credentials",
      },
      { status: 500 }
    );
  }
}
