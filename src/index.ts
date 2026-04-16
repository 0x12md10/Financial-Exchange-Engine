import { bookWithQuantity, orderbook } from "./orderbook";
import Express from "express";
import { OrderInputSchema } from "./types";


let GLOBAL_TRADE_ID = 0;
let ORDER_ID = 0;
const BASE_ASSET = "ETH";
const QUOTE_ASSET = "USDT"

interface Fill {
    "price" : number,
    "qty" : number,
    "tradeId" : number
}


function getOrderId() {
    ORDER_ID++;
    return ORDER_ID;
}


function fillOrder(
  orderId: number,
  price: number,
  quantity: number,
  side: "buy" | "sell",
  type?: "ioc"
): { status: "rejected" | "accepted"; executedQty: number; fills: Fill[] } {

  const fills: Fill[] = [];
  let executedQty = 0;

  const maxFillQuantity = getFillAmount(price, quantity, side);

  // IOC check
  if (type === "ioc" && maxFillQuantity < quantity) {
    return { status: "rejected", executedQty: 0, fills: [] };
  }

//   buy
  if (side === "buy") {

    // sort asks (lowest price first)
    orderbook.asks.sort((a, b) => a.price - b.price);

    for (let i = 0; i < orderbook.asks.length && quantity > 0;) {
      const o = orderbook.asks[i];

      if (o.price <= price) {
        const filledQuantity = Math.min(quantity, o.quantity);

        
        o.quantity -= filledQuantity;
        quantity -= filledQuantity;
        executedQty += filledQuantity;

        
        bookWithQuantity.asks[o.price] -= filledQuantity;
        if (bookWithQuantity.asks[o.price] === 0) {
          delete bookWithQuantity.asks[o.price];
        }

       
        fills.push({
          price: o.price,
          qty: filledQuantity,
          tradeId: GLOBAL_TRADE_ID++,
        });

  
        if (o.quantity === 0) {
          orderbook.asks.splice(i, 1);
        } else {
          i++;
        }

      } else {
        break; 
      }
    }

    // place remaining on bid side
    if (quantity > 0 && type !== "ioc") {
      orderbook.bids.push({
        price,
        quantity,
        side: "bid",
        orderId,
      });

      // maintain sorted bids (highest first)
      orderbook.bids.sort((a, b) => b.price - a.price);

      bookWithQuantity.bids[price] =
        (bookWithQuantity.bids[price] || 0) + quantity;
    }

  }

  else {

    // sort bids (highest price first)
    orderbook.bids.sort((a, b) => b.price - a.price);

    for (let i = 0; i < orderbook.bids.length && quantity > 0;) {
      const o = orderbook.bids[i];

      if (o.price >= price) {
        const filledQuantity = Math.min(quantity, o.quantity);

   
        o.quantity -= filledQuantity;
        quantity -= filledQuantity;
        executedQty += filledQuantity;

        bookWithQuantity.bids[o.price] -= filledQuantity;
        if (bookWithQuantity.bids[o.price] === 0) {
          delete bookWithQuantity.bids[o.price];
        }

        
        fills.push({
          price: o.price,
          qty: filledQuantity,
          tradeId: GLOBAL_TRADE_ID++,
        });

        
        if (o.quantity === 0) {
          orderbook.bids.splice(i, 1);
        } else {
          i++;
        }

      } else {
        break; 
      }
    }

    // place remaining on ask side
    if (quantity > 0 && type !== "ioc") {
      orderbook.asks.push({
        price,
        quantity,
        side: "ask",
        orderId,
      });

      // maintain sorted asks (lowest first)
      orderbook.asks.sort((a, b) => a.price - b.price);

      bookWithQuantity.asks[price] =
        (bookWithQuantity.asks[price] || 0) + quantity;
    }
  }

  return {
    status: "accepted",
    executedQty,
    fills,
  };
}


function getFillAmount(price : number , quantity : number , side : "buy" | "sell") : number {
    let filled = 0;

    if(side === "buy") {
        orderbook.asks.forEach(o => {
            if(o.price <= price) {
                filled += Math.min(o.quantity , quantity);

            }
        });

    } else {
        orderbook.bids.forEach(o=> {
            if(o.price >= price) {
                filled += Math.min(quantity,o.quantity);
            }
        });
    }

    return filled;

}



const app = Express();

app.use(Express.json())

app.listen(3000 , ()=> {
    console.log("Listening on PORT 3000")
})

app.get("/" , (req , res)=> {

    return res.status(200).json({
        "status" : "Healthy",
        "statusCode" : "200"
    })
})

app.post("/api/v1/order" , (req, res)=> {

    const order = OrderInputSchema.safeParse(req.body);

    if(!order.success) {
        return res.status(400).send(order.error.message);
        
    }

    const {baseAsset , quoteAsset , price , quantity , side , kind} = order.data;

    const orderId = getOrderId();


    if(baseAsset !== BASE_ASSET || quoteAsset !== QUOTE_ASSET) {
        res.status(400).send("Invalid base or quote asset");
        return;

    }

    const {executedQty , fills} = fillOrder(orderId , price , quantity,side , kind);
    console.log(bookWithQuantity , orderbook);
    res.send({
        orderId,
        executedQty,
        fills
    });
});