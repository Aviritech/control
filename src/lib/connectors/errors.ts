/** A connector's customer lookup found no such customer (unknown or malformed id). */
export class CustomerNotFound extends Error {
  constructor(message = "Customer not found") {
    super(message);
    this.name = "CustomerNotFound";
  }
}
