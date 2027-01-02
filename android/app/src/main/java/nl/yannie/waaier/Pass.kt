package nl.yannie.waaier

import android.app.Activity
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClient.ProductType
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import org.json.JSONObject

/**
 * The host's pass (docs/server.md, "The host's pass"), a subscription in
 * Google Play: the page's calls `pass`, `buy` and `restore` (app/bridge.js).
 * What the store signed goes to the page as it is; the server checks it.
 * Play answers on a thread of its own, the page on the screen's.
 */
class Pass(private val on: Activity) {
    private var buying: Reply? = null
    private val store = BillingClient.newBuilder(on)
        .setListener { result, all -> on.runOnUiThread { bought(result, all.orEmpty()) } }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()

    fun close() = store.endConnection()

    fun answer(op: String, product: String, reply: Reply) = connected(reply) { if (op == "buy") buy(product, reply) else state(product, reply) }

    private fun connected(reply: Reply, go: () -> Unit) {
        if (store.isReady) return go()
        var said = false // it may say so again at a later connection
        store.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) = on.runOnUiThread {
                if (!said) { said = true; if (ok(result)) go() else fail(result, reply) }
            }
            override fun onBillingServiceDisconnected() {}
        })
    }

    /** The pass I have, and what one costs; trial: the free month is still mine to take. */
    private fun state(product: String, reply: Reply) {
        val all = QueryPurchasesParams.newBuilder().setProductType(ProductType.SUBS).build()
        store.queryPurchasesAsync(all) { result, had -> on.runOnUiThread {
            val mine = had.firstOrNull { product in it.products && paid(it) }
            if (!ok(result)) fail(result, reply)
            else if (mine != null) reply(JSONObject().put("proof", proof(mine)), null)
            else details(product, reply) { found ->
                val said = JSONObject()
                found?.let { offer(it) }?.let { said.put("price", it.pricingPhases.pricingPhaseList.last().formattedPrice).put("trial", free(it)) }
                reply(said, null)
            }
        } }
    }

    private fun details(product: String, reply: Reply, then: (ProductDetails?) -> Unit) {
        val one = QueryProductDetailsParams.Product.newBuilder().setProductId(product).setProductType(ProductType.SUBS).build()
        store.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(listOf(one)).build()) { result, found -> on.runOnUiThread {
            if (ok(result)) then(found.productDetailsList.firstOrNull()) else fail(result, reply)
        } }
    }

    /** Play names only the offers this person may take: the one that starts free, else the first. */
    private fun offer(d: ProductDetails) = d.subscriptionOfferDetails?.let { all -> all.firstOrNull(::free) ?: all.firstOrNull() }

    private fun free(o: ProductDetails.SubscriptionOfferDetails) = o.pricingPhases.pricingPhaseList.first().priceAmountMicros == 0L

    private fun buy(product: String, reply: Reply) = details(product, reply) { found ->
        val offer = found?.let(::offer) ?: return@details reply(null, "NotFoundError: The store has no pass")
        val what = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(found).setOfferToken(offer.offerToken).build()
        buying?.invoke(JSONObject(), null)
        buying = reply
        val result = store.launchBillingFlow(on, BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(what)).build())
        if (!ok(result)) { buying = null; fail(result, reply) }
    }

    /** Bought in Play's window, or not; or paid later, when nobody waits for it: the page asks in its next group. */
    private fun bought(result: BillingResult, all: List<Purchase>) {
        val mine = all.firstOrNull(::paid)
        val reply = buying ?: return
        buying = null
        when {
            mine != null -> reply(JSONObject().put("proof", proof(mine)), null)
            all.isNotEmpty() -> reply(JSONObject().put("pending", true), null)
            ok(result) || result.responseCode == BillingResponseCode.USER_CANCELED -> reply(JSONObject(), null)
            else -> fail(result, reply)
        }
    }

    /** Paid; and received, which Play wants to hear within three days, else it gives the money back. */
    private fun paid(p: Purchase): Boolean {
        if (p.purchaseState != Purchase.PurchaseState.PURCHASED) return false
        if (!p.isAcknowledged) store.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.purchaseToken).build()) {}
        return true
    }

    private fun proof(p: Purchase) = JSONObject().put("store", "google").put("text", p.originalJson).put("sig", p.signature)
    private fun ok(r: BillingResult) = r.responseCode == BillingResponseCode.OK
    private fun fail(r: BillingResult, reply: Reply) = reply(null, "NetworkError: Google Play ${r.responseCode} ${r.debugMessage}")
}
