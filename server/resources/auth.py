import logging
from datetime import timedelta
from typing import Any, Dict, Optional

from apiflask import APIBlueprint, abort
from flask import after_this_request
from flask_jwt_extended import (
    create_access_token,
    get_current_user,
    jwt_required,
    set_access_cookies,
    unset_jwt_cookies,
)

from constants import GATED_USERS
from helpers import check_password, get_or_404, hash_password
from queries import get_user_by_email
from resources.schemas.auth import LoginIn, SignupIn, UserResponse
from resources.schemas.common import ERROR_RESPONSES, SECURITY, ErrorResponse, MessageResponse
from utils.id_generator import generate_id
from utils.pg_bulk_ops import upsert_user

logger = logging.getLogger(__name__)

auth_blueprint = APIBlueprint("auth", __name__)


@auth_blueprint.post("/api/auth/signup")
@auth_blueprint.input(SignupIn, arg_name="body")
@auth_blueprint.output(MessageResponse, status_code=201)
@auth_blueprint.doc(responses={**ERROR_RESPONSES, 403: {"description": "Not in the private beta", "schema": ErrorResponse}})
def signup_user_api(body: SignupIn):
    if get_user_by_email(body.email):
        logger.warning(f"Signup attempt with existing email: {body.email}")
        abort(400, message="User Already Exists")
    if body.email not in GATED_USERS:
        # For now, the user must be gated
        logger.warning(f"Signup attempt by non-gated user: {body.email}")
        abort(403, message="User Not Signed Up For Private Beta")

    user: Dict[str, Any] = {
        "id": generate_id("user"),
        "first_name": body.first_name,
        "last_name": body.last_name,
        "email": body.email,
        "password_hash": hash_password(body.password),
    }
    if not upsert_user(user):
        logger.warning(f"User already exists: {body.email}")
        abort(400, message="User Already Exists")
    logger.info(f"New user created: {body.email}")
    return MessageResponse(message="Created User"), 201


@auth_blueprint.post("/api/auth/login")
@auth_blueprint.input(LoginIn, arg_name="body")
@auth_blueprint.output(MessageResponse)
@auth_blueprint.doc(responses={**ERROR_RESPONSES, 401: {"description": "Invalid credentials", "schema": ErrorResponse}})
def login_user_api(body: LoginIn):
    user: Optional[Dict[str, Any]] = get_user_by_email(body.email)
    if user is None:
        logger.warning(f"Login attempt with non-existent email: {body.email}")
        abort(401, message="Email or password invalid")
    if not check_password(user["password_hash"], body.password):
        logger.warning(f"Login attempt with invalid password for: {body.email}")
        abort(401, message="Email or password invalid")

    access_token: str = create_access_token(identity=str(user["id"]), expires_delta=timedelta(days=3))

    @after_this_request
    def set_cookies(response):
        set_access_cookies(response, access_token)
        return response

    logger.info(f"User logged in successfully: {body.email}")
    return MessageResponse(message="Logged in")


# Because the JWTs are stored in an httponly cookie now, we cannot
# log the user out by simply deleting the cookie in the frontend.
# We need the backend to send us a response to delete the cookies
# in order to logout. unset_jwt_cookies is a helper function to
# do just that.
@auth_blueprint.post("/api/auth/logout")
@auth_blueprint.output(MessageResponse)
def logout_api():
    @after_this_request
    def unset_cookies(response):
        unset_jwt_cookies(response)
        return response

    logger.info("User logged out")
    return MessageResponse(message="Logged out")


@auth_blueprint.get("/api/auth/me")
@auth_blueprint.output(UserResponse)
@auth_blueprint.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def get_current_user_api():
    """Returns the current authenticated user's information."""
    user = get_or_404(get_current_user(), "User not found")
    return {"data": {**user, "id": str(user["id"])}}
