import { remove, retrieve, update } from "../../handlers"

export const GET = retrieve("post")
export const POST = update("post")
export const DELETE = remove("post")
