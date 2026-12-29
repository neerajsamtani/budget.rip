import csv

from apiflask import APIBlueprint, abort
from flask_jwt_extended import jwt_required

from domain import import_fidelity
from models.database import SessionLocal
from models.sql_models import BankAccount, FidelityImport
from queries import investment_history
from resources.schemas.common import ERROR_RESPONSES, SECURITY, MessageResponse
from resources.schemas.investments import FidelityFile, InvestmentResponse

investments = APIBlueprint("investments", __name__, url_prefix="/api/investments")


def fidelity_account(db, account_id, lock=False):
    query = db.query(BankAccount).filter_by(id=account_id, status="active")
    account = (query.with_for_update() if lock else query).first()
    if not account or "fidelity" not in account.institution_name.lower():
        abort(404, message="Connect an active Fidelity account.")
    return account


@investments.get("/<account_id>")
@investments.output(InvestmentResponse)
@investments.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def history(account_id):
    with SessionLocal() as db:
        fidelity_account(db, account_id)
        try:
            return {"data": investment_history(db, account_id)}
        except ValueError as exc:
            abort(400, message=str(exc))


@investments.post("/<account_id>/import")
@investments.input(FidelityFile, arg_name="body")
@investments.output(MessageResponse)
@investments.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def upload(account_id, body):
    with SessionLocal.begin() as db:
        account = fidelity_account(db, account_id, lock=True)
        try:
            added = import_fidelity(db, account, body.csv)
        except csv.Error:
            abort(400, message="Invalid CSV format.")
        except ValueError as exc:
            abort(400, message=str(exc))
    return {"message": f"Added {added} Fidelity rows."}


@investments.delete("/<account_id>/import")
@investments.output(MessageResponse)
@investments.doc(security=SECURITY, responses=ERROR_RESPONSES)
@jwt_required()
def clear_import(account_id):
    with SessionLocal.begin() as db:
        fidelity_account(db, account_id, lock=True)
        db.query(FidelityImport).filter_by(account_id=account_id).delete()
    return {"message": "Removed imported activity. Stripe history is unchanged."}
