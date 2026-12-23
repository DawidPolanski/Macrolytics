import { auth } from "@/lib/auth";

export async function GET(request: Request, context: RouteContext<"/api/auth/[...path]">) {
  return auth().handler().GET(request, context);
}
export async function POST(request: Request, context: RouteContext<"/api/auth/[...path]">) {
  return auth().handler().POST(request, context);
}
