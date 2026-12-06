import { useAddress } from "@/hooks/use-address"

export function addressState<T extends string | number | boolean>(key: string, initial: T, values?: readonly T[]) {
  const read = (raw: string | null): T => {
    if (raw === null) return initial
    if (values) return values.find((v) => String(v) === raw) ?? initial
    return (typeof initial === "boolean" ? raw === "true" : raw) as T
  }
  return function useAddressState() {
    const { params, set } = useAddress()
    return [read(params.get(key)), (v: T) => set({ [key]: v === initial ? "" : String(v) })] as const
  }
}
