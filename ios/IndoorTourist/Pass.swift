import StoreKit

// The host's pass (docs/server.md, "The host's pass"), a subscription in the
// App Store: the page's calls `pass`, `buy` and `restore` (app/bridge.js).
// What the store signed goes to the page as it is; the server checks it.
@MainActor
enum Pass {
    // What the store says outside a purchase here (a parent said yes, another
    // device): noted as received; the page asks for it in its next group.
    private static var news: Task<Void, Never>?
    static func listen() {
        guard news == nil else { return }
        news = Task {
            for await change in Transaction.updates { if case .verified(let t) = change { await t.finish() } }
        }
    }

    static func answer(_ op: String, _ id: String, _ reply: @escaping WebController.Reply) {
        Task {
            do {
                switch op {
                case "buy": reply(try await buy(id), nil)
                case "restore":
                    try await AppStore.sync()
                    reply(try await state(id), nil)
                default: reply(try await state(id), nil)
                }
            } catch {
                reply(nil, "NetworkError: " + error.localizedDescription)
            }
        }
    }

    // The pass I have, and what one costs; trial: the free month is still mine to take.
    private static func state(_ id: String) async throws -> [String: Any] {
        if let proof = await mine(id) { return ["proof": proof] }
        guard let product = try await Product.products(for: [id]).first else { return [:] }
        var said: [String: Any] = ["price": product.displayPrice, "trial": false]
        if let s = product.subscription, s.introductoryOffer?.paymentMode == .freeTrial { said["trial"] = await s.isEligibleForIntroOffer }
        return said
    }

    private static func mine(_ id: String) async -> [String: String]? {
        for await one in Transaction.currentEntitlements {
            if case .verified(let t) = one, t.productID == id { return proof(one) }
        }
        return nil
    }

    private static func proof(_ one: VerificationResult<Transaction>) -> [String: String] { ["store": "apple", "text": one.jwsRepresentation] }

    private static func buy(_ id: String) async throws -> [String: Any] {
        guard let product = try await Product.products(for: [id]).first else { throw StoreKitError.notAvailableInStorefront }
        switch try await product.purchase() {
        case .success(let one):
            guard case .verified(let t) = one else { throw StoreKitError.unknown }
            await t.finish()
            return ["proof": proof(one)]
        case .pending: return ["pending": true]
        default: return [:]
        }
    }
}
