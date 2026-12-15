import logging

from apiflask import APIBlueprint
from flask_jwt_extended import get_current_user, jwt_required

from models.database import SessionLocal
from models.sql_models import Tag
from resources.schemas.common import SECURITY
from resources.schemas.tags import TagListResponse

logger = logging.getLogger(__name__)

tags_blueprint = APIBlueprint("tags", __name__)


@tags_blueprint.get("/api/tags")
@tags_blueprint.output(TagListResponse)
@tags_blueprint.doc(security=SECURITY)
@jwt_required()
def get_all_tags_api():
    user = get_current_user()
    with SessionLocal.begin() as db:
        tags = db.query(Tag).filter(Tag.user_id == user["id"]).order_by(Tag.name).all()
        return {"data": [{"id": tag.id, "name": tag.name} for tag in tags]}
