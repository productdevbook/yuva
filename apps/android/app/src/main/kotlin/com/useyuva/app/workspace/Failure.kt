package com.useyuva.app.workspace

import com.useyuva.app.api.ApiException
import java.io.IOException
import kotlinx.coroutines.CancellationException

/** Why something could not be loaded or done, as a screen shows it. */
sealed interface Failure {
    data object Offline : Failure
    data object NotFound : Failure
    data class Refused(val detail: String?) : Failure

    data object PushOff : Failure

    /** A file is more than one message can hold. */
    data class TooLarge(val name: String) : Failure

    companion object {
        fun of(error: Exception): Failure = when (error) {
            is CancellationException -> throw error
            is FailureException -> error.failure
            is IOException -> Offline
            is ApiException -> when {
                error.status == 404 -> NotFound
                error is ApiException.Refused -> Refused(error.problem.detail)
                else -> Refused(null)
            }
            else -> Refused(null)
        }
    }
}

class FailureException(val failure: Failure) : Exception()

/** Null when it could not be loaded and nobody needs to know. */
suspend fun <T> quietly(work: suspend () -> T): T? = try {
    work()
} catch (cancelled: CancellationException) {
    throw cancelled
} catch (_: Exception) {
    null
}
