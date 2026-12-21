import { useEffect, useRef } from "react";
import Art from "./Art";

export type CartLine = {
  id: number;
  title: string;
  category: string;
  kind: string;
  price: number;
  stock: number;
  version: number;
  quantity: number;
};
export const cartTotal = (lines: CartLine[]) =>
  lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
export const formatPrice = (minor: number) =>
  "₹" + (minor / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export function CartLines({
  lines,
  change,
}: {
  lines: CartLine[];
  change?: (id: number, quantity: number) => void;
}) {
  return (
    <ul className="cart-lines">
      {lines.map((line) => (
        <li key={line.id}>
          <Art category={line.category} title={line.title} decorative />
          <div>
            <b>{line.title}</b>
            <p>{formatPrice(line.price)} each</p>
            {change ? (
              <>
                {line.kind === "fixed" ? (
                  <label>
                    Quantity for {line.title}
                    <select
                      value={line.quantity}
                      onChange={(event) =>
                        change(line.id, Number(event.target.value))
                      }
                    >
                      {Array.from(
                        { length: Math.min(50, line.stock) },
                        (_, index) => (
                          <option key={index + 1}>{index + 1}</option>
                        ),
                      )}
                    </select>
                  </label>
                ) : (
                  <p>Quantity 1 · Buy Now</p>
                )}
                <button className="outline" onClick={() => change(line.id, 0)}>
                  Remove
                </button>
              </>
            ) : (
              <p>Quantity {line.quantity}</p>
            )}
          </div>
          <strong>{formatPrice(line.price * line.quantity)}</strong>
        </li>
      ))}
    </ul>
  );
}

export default function CartDrawer({
  open,
  close,
  lines,
  change,
  checkout,
}: {
  open: boolean;
  close: () => void;
  lines: CartLine[];
  change: (id: number, quantity: number) => void;
  checkout: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      trigger.current = document.activeElement as HTMLElement;
      node.showModal();
    }
    if (!open && node.open) {
      node.close();
      trigger.current?.focus();
    }
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="cart-drawer"
      aria-labelledby="drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="row">
        <h2 id="drawer-title">Cart</h2>
        <button className="outline" onClick={close}>
          Close cart
        </button>
      </div>
      {lines.length ? (
        <>
          <CartLines lines={lines} change={change} />
          <div className="row">
            <b>Total</b>
            <strong>{formatPrice(cartTotal(lines))}</strong>
          </div>
          <button onClick={checkout}>Review checkout</button>
        </>
      ) : (
        <p>Your cart is empty. Add a fixed-price or Buy Now product.</p>
      )}
    </dialog>
  );
}
