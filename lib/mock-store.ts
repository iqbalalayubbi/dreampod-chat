import { nanoid } from "nanoid";

export type SenderType = "customer" | "frontdesk";

export type ChatMessage = {
  id: string;
  orderId: string;
  roomId: string;
  senderType: SenderType;
  senderId: string;
  text: string;
  createdAt: string;
};

export type OrderRoomLink = {
  orderId: string;
  roomId: string;
  customerId: string;
  frontdeskId: string;
  status: "active" | "closed";
};

type Store = {
  orderLinks: OrderRoomLink[];
  messages: ChatMessage[];
  nextOrderNumber: number;
  nextRoomNumber: number;
  nextCustomerNumber: number;
};

function pickNextNumber(values: string[], prefix: string, fallback: number) {
  const max = values.reduce((acc, value) => {
    if (!value.startsWith(prefix)) return acc;
    const parsed = Number(value.slice(prefix.length));
    if (!Number.isFinite(parsed)) return acc;
    return Math.max(acc, parsed);
  }, 0);
  return Math.max(fallback, max + 1);
}

function createInitialStore(): Store {
  const seededOrders: OrderRoomLink[] = [
    {
      orderId: "ORD-1001",
      roomId: "ROOM-101",
      customerId: "CUS-1",
      frontdeskId: "FD-1",
      status: "active",
    },
    {
      orderId: "ORD-1002",
      roomId: "ROOM-102",
      customerId: "CUS-2",
      frontdeskId: "FD-1",
      status: "active",
    },
  ];

  return {
    orderLinks: seededOrders,
    messages: [],
    nextOrderNumber: pickNextNumber(
      seededOrders.map((o) => o.orderId),
      "ORD-",
      1003,
    ),
    nextRoomNumber: pickNextNumber(
      seededOrders.map((o) => o.roomId),
      "ROOM-",
      103,
    ),
    nextCustomerNumber: pickNextNumber(
      seededOrders.map((o) => o.customerId),
      "CUS-",
      3,
    ),
  };
}

const globalStore = globalThis as typeof globalThis & {
  __dreampodChatStore?: Store;
};
const store = globalStore.__dreampodChatStore ?? createInitialStore();
globalStore.__dreampodChatStore = store;

export function listOrdersByFrontdesk(frontdeskId: string) {
  return store.orderLinks.filter(
    (o) => o.frontdeskId === frontdeskId && o.status === "active",
  );
}

export function getOrder(orderId: string) {
  return store.orderLinks.find((o) => o.orderId === orderId);
}

export function createCustomerSession(frontdeskId = "FD-1") {
  const order: OrderRoomLink = {
    orderId: `ORD-${store.nextOrderNumber++}`,
    roomId: `ROOM-${store.nextRoomNumber++}`,
    customerId: `CUS-${store.nextCustomerNumber++}`,
    frontdeskId,
    status: "active",
  };

  store.orderLinks.unshift(order);
  return order;
}

export function listMessages(orderId: string) {
  return store.messages
    .filter((m) => m.orderId === orderId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function createMessage(input: {
  orderId: string;
  senderType: SenderType;
  senderId: string;
  text: string;
}) {
  const order = getOrder(input.orderId);
  if (!order) throw new Error("ORDER_NOT_FOUND");

  const msg: ChatMessage = {
    id: nanoid(),
    orderId: order.orderId,
    roomId: order.roomId,
    senderType: input.senderType,
    senderId: input.senderId,
    text: input.text,
    createdAt: new Date().toISOString(),
  };
  store.messages.push(msg);
  return msg;
}
