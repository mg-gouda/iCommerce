import { remove, retrieve, update } from "../../handlers"

export const GET = retrieve("page")
export const POST = update("page")
export const DELETE = remove("page")
