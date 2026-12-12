const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// Use with router.param("id", validateObjectIdParam) so every route that
// has an :id in its path rejects malformed ids with a clear 400 instead of
// reaching the database.
export const validateObjectIdParam = (req, res, next, value) => {
    if (!OBJECT_ID.test(String(value))) {
        return res.status(400).json({
            success: false,
            message: "Invalid id."
        });
    }

    return next();
};
