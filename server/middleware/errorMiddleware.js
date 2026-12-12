// Handles requests to routes that do not exist.
export const notFound = (req, res) => {
    res.status(404).json({
        success: false,
        message: `Route not found: ${req.originalUrl}`
    });
};

// One place that turns any thrown error into a safe JSON response.
// Internal details are logged on the server but never sent to the browser
// for server errors.
export const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    // Malformed JSON in the request body
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "The request body is not valid JSON."
        });
    }

    // Request body larger than the allowed limit
    if (err.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "The request is too large."
        });
    }

    // Bad id format that reached the database layer
    if (err.name === "CastError") {
        return res.status(400).json({
            success: false,
            message: "Invalid id."
        });
    }

    const status =
        Number.isInteger(err.status) && err.status >= 400 && err.status < 600
            ? err.status
            : 500;

    if (status >= 500) {
        console.error("Server Error:", err);
    }

    return res.status(status).json({
        success: false,
        message:
            status >= 500
                ? "Something went wrong on the server. Please try again."
                : err.message || "Request failed."
    });
};